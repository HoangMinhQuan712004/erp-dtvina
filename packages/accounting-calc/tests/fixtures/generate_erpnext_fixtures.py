"""
Regenerates invoice-cases.json and schedule-cases.json: the cases below, calculated by ERPNext itself.

Nothing is saved in ERPNext. Each case is built in memory with `frappe.get_doc({...})` (never `insert`) and run
through `calculate_taxes_and_totals` and `PaymentScheduleService.set_payment_schedule`. Item Tax Templates and Payment
Terms Templates of a case are served from the dictionaries below by patching the three functions that would read them
from the database; every other line of ERPNext runs as it is. The rounding method, currency precision, the smallest
currency fraction and `round_row_wise_tax` of a case are patched the same way (in the process only).

Run from the erp2 root, with the bench container of /root/jobs/erpnext/.local-dev up:

    docker cp packages/accounting-calc/tests/fixtures/generate_erpnext_fixtures.py erpnext-dev-bench-1:/tmp/gen.py
    docker exec erpnext-dev-bench-1 bash -lc 'cd /home/frappe/frappe-bench/sites && \
      /home/frappe/frappe-bench/env/bin/python /tmp/gen.py /tmp/fixtures-out'
    docker cp erpnext-dev-bench-1:/tmp/fixtures-out/. packages/accounting-calc/tests/fixtures/

The cases are written in the package's own camelCase input shape (`InvoiceInput` and `PaymentScheduleInput` terms), so
the test feeds the very same object to the package that was fed to ERPNext.
"""

import json
import os
import re
import sys

import frappe
from frappe.utils import getdate

SITE = "erpnext.localhost"
COMPANY = "Công ty Cổ phần Cà phê Mộc Lam"

VAT = "33311"

TEMPLATES = {
	"T0": [{"taxType": VAT, "taxRate": 0}],
	"T5": [{"taxType": VAT, "taxRate": 5}],
	"T8": [{"taxType": VAT, "taxRate": 8}],
	"T10": [{"taxType": VAT, "taxRate": 10}],
	"NOSHIP": [{"taxType": "SHIP", "notApplicable": True}],
	"EXEMPT": [{"taxType": VAT, "notApplicable": True}],
}

CHARGE = {
	"actual": "Actual",
	"onNetTotal": "On Net Total",
	"onPreviousRowAmount": "On Previous Row Amount",
	"onPreviousRowTotal": "On Previous Row Total",
	"onItemQuantity": "On Item Quantity",
}
CATEGORY = {"valuationAndTotal": "Valuation and Total", "valuation": "Valuation", "total": "Total"}
BASIS = {
	"daysAfterInvoiceDate": "Day(s) after invoice date",
	"daysAfterEndOfInvoiceMonth": "Day(s) after the end of the invoice month",
	"monthsAfterEndOfInvoiceMonth": "Month(s) after the end of the invoice month",
}


def snake(name):
	return re.sub(r"([A-Z])", lambda m: "_" + m.group(1).lower(), name)


def camel(name):
	head, *rest = name.split("_")
	return head + "".join(part.capitalize() for part in rest)


def item(qty, rate=None, **extra):
	row = {"qty": qty}
	if rate is not None:
		row["rate"] = rate
	row.update(extra)
	return row


def vat(rate=10, **extra):
	return {"chargeType": "onNetTotal", "accountHead": VAT, "description": "VAT", "rate": rate, **extra}


def case(name, description, kind="sales", options=None, **fields):
	return {
		"name": name,
		"description": description,
		"options": options or {},
		"input": {"kind": kind, **fields},
	}


MIXED_ITEMS = [
	item(3, 125000, itemTaxTemplate="T0"),
	item(7, 48500, itemTaxTemplate="T5"),
	item(2.5, 199999, itemTaxTemplate="T8"),
	item(11, 33333, itemTaxTemplate="T10"),
	item(4, 77777),
]

INVOICE_CASES = [
	case(
		"multi-rate-exclusive",
		"Five lines at 0, 5, 8, 10 percent from item tax templates and the row's own 10 percent; prices without tax.",
		items=MIXED_ITEMS,
		taxes=[vat(10)],
	),
	case(
		"inclusive-multi-rate",
		"The same lines with tax included in the price.",
		items=MIXED_ITEMS,
		taxes=[vat(10, includedInPrintRate=True)],
		itemTaxTemplates=TEMPLATES,
	),
	case(
		"inclusive-additional-discount",
		"Tax included in the price, with an additional discount of 5 percent on the grand total.",
		items=MIXED_ITEMS,
		taxes=[vat(10, includedInPrintRate=True)],
		applyDiscountOn="grandTotal",
		additionalDiscountPercentage=5,
	),
	case(
		"previous-row-amount",
		"A surcharge of 5 percent on the amount of the VAT row.",
		items=[item(5, 90000, itemTaxTemplate="T10"), item(2, 310000, itemTaxTemplate="T5"), item(9, 12345)],
		taxes=[vat(10), {"chargeType": "onPreviousRowAmount", "rowId": 1, "accountHead": "SURCH", "rate": 5}],
	),
	case(
		"previous-row-total",
		"Three rows: VAT 8 percent, an environment fee of 2 percent on row 1's running total, 5 percent on the net.",
		items=[item(6, 150000), item(3, 99999), item(1, 1234567)],
		taxes=[
			vat(8),
			{"chargeType": "onPreviousRowTotal", "rowId": 1, "accountHead": "ENV", "rate": 2},
			{"chargeType": "onNetTotal", "accountHead": "OTHER", "rate": 5},
		],
	),
	case(
		"actual-charge",
		"A fixed freight of 100,001 split over three unequal lines, then 10 percent VAT on the net.",
		items=[item(3, 111111), item(2, 70001), item(7, 5555)],
		taxes=[{"chargeType": "actual", "accountHead": "SHIP", "taxAmount": 100001}, vat(10)],
	),
	case(
		"actual-not-applicable",
		"A fixed freight that does not apply to the middle line (item tax template marks it N/A).",
		items=[item(3, 111111), item(2, 70001, itemTaxTemplate="NOSHIP"), item(7, 5555)],
		taxes=[{"chargeType": "actual", "accountHead": "SHIP", "taxAmount": 50000}, vat(10)],
	),
	case(
		"exempt-line",
		"A line the VAT row does not apply to (template N/A) next to taxed lines.",
		items=[item(2, 500000, itemTaxTemplate="EXEMPT"), item(3, 120000, itemTaxTemplate="T8")],
		taxes=[vat(10)],
	),
	case(
		"on-item-quantity",
		"An excise of 1,500 per unit, then VAT 10 percent on the running total.",
		items=[item(24, 15000), item(12.5, 23999)],
		taxes=[
			{"chargeType": "onItemQuantity", "accountHead": "EXCISE", "rate": 1500},
			{"chargeType": "onPreviousRowTotal", "rowId": 1, "accountHead": "VAT2", "rate": 10},
		],
	),
	case(
		"line-discount-percent",
		"Price list rate with a line discount in percent on each line.",
		items=[
			item(10, None, priceListRate=200000, discountPercentage=10),
			item(3, None, priceListRate=99999, discountPercentage=7.5),
			item(4, None, priceListRate=15000),
		],
		taxes=[vat(10)],
	),
	case(
		"line-discount-amount",
		"Price list rate with a line discount as an amount.",
		items=[item(5, None, priceListRate=200000, discountAmount=15000), item(2, None, priceListRate=88888, discountAmount=1)],
		taxes=[vat(8)],
	),
	case(
		"margin",
		"Margin in percent and as an amount, with a line discount on top.",
		items=[
			item(4, None, priceListRate=100000, marginType="percentage", marginRateOrAmount=12.5, discountPercentage=5),
			item(2, None, priceListRate=100000, marginType="amount", marginRateOrAmount=8000),
		],
		taxes=[vat(10)],
	),
	case(
		"typed-rate-against-price-list",
		"A typed rate above the price list (becomes a margin), below it (becomes a discount) and equal to the calculated one.",
		items=[
			item(2, 250000, priceListRate=200000),
			item(2, 150000, priceListRate=200000),
			item(2, 180000, priceListRate=200000, discountPercentage=10),
		],
		taxes=[vat(10)],
	),
	case(
		"additional-discount-grand-total-percent",
		"5 percent additional discount on the grand total with mixed tax rates.",
		items=MIXED_ITEMS,
		taxes=[vat(10)],
		applyDiscountOn="grandTotal",
		additionalDiscountPercentage=5,
	),
	case(
		"additional-discount-grand-total-amount",
		"An additional discount of 250,000 on the grand total, with a fixed charge and VAT.",
		items=[item(3, 111111), item(2, 70001, itemTaxTemplate="T5"), item(7, 5555, itemTaxTemplate="T8")],
		taxes=[{"chargeType": "actual", "accountHead": "SHIP", "taxAmount": 30000}, vat(10)],
		applyDiscountOn="grandTotal",
		discountAmount=250000,
	),
	case(
		"additional-discount-net-total",
		"An additional discount of 120,000 on the net total.",
		items=MIXED_ITEMS,
		taxes=[vat(10)],
		applyDiscountOn="netTotal",
		discountAmount=120000,
	),
	case(
		"additional-discount-net-total-percent",
		"7.5 percent additional discount on the net total of prices that include tax.",
		items=MIXED_ITEMS,
		taxes=[vat(10, includedInPrintRate=True)],
		applyDiscountOn="netTotal",
		additionalDiscountPercentage=7.5,
	),
	case(
		"cash-discount-not-spread",
		"A cash (non trade) discount on the grand total: taken off the total, not spread over the lines.",
		items=[item(3, 111111), item(2, 70001)],
		taxes=[vat(10)],
		applyDiscountOn="grandTotal",
		discountAmount=100000,
		isCashOrNonTradeDiscount=True,
	),
	case(
		"rounded-total-precision-2",
		"Money with two decimals: the rounded total is a whole number and the rounding adjustment the difference.",
		options={"precision": {"currency": 2, "float": 3}},
		items=[item(3, 19.99), item(7, 4.35), item(1.5, 12.34)],
		taxes=[vat(8.25)],
	),
	case(
		"rounded-total-smallest-fraction",
		"Rounded total in steps of 0.05 (smallest currency fraction).",
		options={"precision": {"currency": 2, "float": 3}, "smallestCurrencyFraction": 0.05},
		items=[item(3, 19.99), item(7, 4.37)],
		taxes=[vat(8)],
	),
	case(
		"disable-rounded-total",
		"Rounded total switched off: rounded total and rounding adjustment are 0.",
		options={"precision": {"currency": 2, "float": 3}},
		items=[item(3, 19.99), item(7, 4.35)],
		taxes=[vat(8.25)],
		disableRoundedTotal=True,
	),
	case(
		"round-row-wise-tax",
		"Accounts Settings round_row_wise_tax on: each tax amount is rounded per item.",
		options={"roundRowWiseTax": True},
		items=[item(3, 33333), item(3, 33333), item(3, 33333)],
		taxes=[vat(8, includedInPrintRate=True)],
	),
	case(
		"sales-return",
		"A return against another invoice: negative quantities, a discount and taxes; it keeps its own outstanding.",
		items=[item(-2, 125000, itemTaxTemplate="T10"), item(-3, 48500, itemTaxTemplate="T5")],
		taxes=[vat(10)],
		isReturn=True,
		returnAgainst="ORIGINAL-INVOICE",
		updateOutstandingForSelf=True,
		additionalDiscountPercentage=2,
		applyDiscountOn="netTotal",
	),
	case(
		"sales-return-reduces-original",
		"A return that does not keep its own outstanding (it reduces the invoice it returns): outstanding 0.",
		items=[item(-1, 200000)],
		taxes=[vat(10)],
		isReturn=True,
		returnAgainst="ORIGINAL-INVOICE",
		updateOutstandingForSelf=False,
	),
	case(
		"return-zero-quantity",
		"A return line with quantity 0: amount is minus the rate.",
		items=[item(0, 75000), item(-2, 10000)],
		taxes=[vat(10)],
		isReturn=True,
	),
	case(
		"debit-note-zero-quantity",
		"A debit note line with quantity 0: amount is the rate.",
		items=[item(0, 75000)],
		taxes=[vat(10)],
		isDebitNote=True,
	),
	case(
		"purchase-valuation-and-deduction",
		"Purchase: VAT added, a valuation-only freight, and a 2 percent deduction.",
		kind="purchase",
		items=[item(10, 87000), item(4, 250000)],
		taxes=[
			vat(10, category="total", addDeductTax="add"),
			{"chargeType": "actual", "accountHead": "FREIGHT", "taxAmount": 90000, "category": "valuation", "addDeductTax": "add"},
			{"chargeType": "onNetTotal", "accountHead": "WHT", "rate": 2, "category": "total", "addDeductTax": "deduct"},
		],
	),
	case(
		"purchase-inclusive",
		"Purchase with tax included in the price and an additional discount.",
		kind="purchase",
		items=[item(5, 110000), item(3, 55000)],
		taxes=[vat(10, includedInPrintRate=True, category="total", addDeductTax="add")],
		applyDiscountOn="grandTotal",
		discountAmount=25000,
	),
	case(
		"foreign-currency",
		"US dollars at 24,850.5: the base columns are the invoice's amounts at the rate.",
		options={"precision": {"currency": 2, "float": 3}},
		currency="USD",
		conversionRate=24850.5,
		items=[item(3, 19.99), item(12, 4.35)],
		taxes=[vat(10)],
		partyAccountCurrency="USD",
	),
	case(
		"ties-bankers",
		"Amounts ending in exactly .5, rounded as Banker's Rounding.",
		options={"roundingMethod": "bankers"},
		items=[item(0.5, 25), item(1.5, 25), item(2.5, 25), item(0.5, 35)],
		taxes=[vat(10)],
	),
	case(
		"ties-bankers-legacy",
		"The same amounts under Banker's Rounding (legacy), ERPNext's own default.",
		options={"roundingMethod": "bankersLegacy"},
		items=[item(0.5, 25), item(1.5, 25), item(2.5, 25), item(0.5, 35)],
		taxes=[vat(10)],
	),
	case(
		"ties-commercial",
		"The same amounts under Commercial Rounding (half away from zero).",
		options={"roundingMethod": "commercial"},
		items=[item(0.5, 25), item(1.5, 25), item(2.5, 25), item(0.5, 35)],
		taxes=[vat(10)],
	),
	case(
		"stock-quantity",
		"Quantity in a bigger unit: stock quantity is quantity times the conversion factor.",
		items=[item(2.5, 120000, conversionFactor=12), item(3, 9000, conversionFactor=0.5), item(1, 5000)],
		taxes=[vat(10)],
	),
	case(
		"advance-and-outstanding",
		"An advance of 500,000 taken off what is owed.",
		items=[item(4, 300000)],
		taxes=[vat(10)],
		advances=[{"allocatedAmount": 500000}],
	),
	case(
		"purchase-write-off-and-paid",
		"Purchase with a write-off and a part paid at once.",
		kind="purchase",
		items=[item(10, 87000)],
		taxes=[vat(10, category="total", addDeductTax="add")],
		writeOffAmount=1000,
		paidAmount=300000,
	),
	case(
		"no-taxes",
		"No tax rows: the grand total is the net total.",
		items=[item(3, 111111), item(2, 70001)],
	),
]

TERMS_5050 = [
	{"paymentTerm": "T-0", "invoicePortion": 50, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 0},
	{"paymentTerm": "T-30", "invoicePortion": 50, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 30},
]
TERMS_MONTHLY = [
	{"paymentTerm": "M1", "invoicePortion": 30, "dueDateBasedOn": "monthsAfterEndOfInvoiceMonth", "creditMonths": 1},
	{"paymentTerm": "M2", "invoicePortion": 30, "dueDateBasedOn": "monthsAfterEndOfInvoiceMonth", "creditMonths": 2},
	{"paymentTerm": "M3", "invoicePortion": 40, "dueDateBasedOn": "monthsAfterEndOfInvoiceMonth", "creditMonths": 3},
]

# Every schedule case is run on a calculated invoice of `invoice` (a name above) plus these extras.
SCHEDULE_CASES = [
	{
		"name": "split-50-50",
		"description": "Half at once, half after 30 days.",
		"invoice": "multi-rate-exclusive",
		"postingDate": "2026-03-10",
		"terms": TERMS_5050,
	},
	{
		"name": "monthly-from-month-end",
		"description": "Three instalments at the end of the 1st, 2nd and 3rd month after the invoice month (30/30/40), invoice on 31 January.",
		"invoice": "multi-rate-exclusive",
		"postingDate": "2026-01-31",
		"terms": TERMS_MONTHLY,
	},
	{
		"name": "deposit-and-end-of-month",
		"description": "30 percent now, 70 percent 15 days after the end of the month; the 70 percent has a 2 percent early discount valid 10 days.",
		"invoice": "additional-discount-net-total",
		"postingDate": "2026-02-20",
		"terms": [
			{"paymentTerm": "DEP", "invoicePortion": 30, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 0},
			{
				"paymentTerm": "NET",
				"invoicePortion": 70,
				"dueDateBasedOn": "daysAfterEndOfInvoiceMonth",
				"creditDays": 15,
				"discountType": "percentage",
				"discount": 2,
				"discountValidityBasedOn": "daysAfterInvoiceDate",
				"discountValidity": 10,
			},
		],
	},
	{
		"name": "amount-discount-end-of-month-validity",
		"description": "An early discount of a fixed amount that holds until the end of the following month.",
		"invoice": "multi-rate-exclusive",
		"postingDate": "2026-05-15",
		"terms": [
			{
				"paymentTerm": "X",
				"invoicePortion": 100,
				"dueDateBasedOn": "monthsAfterEndOfInvoiceMonth",
				"creditMonths": 2,
				"discountType": "amount",
				"discount": 50000,
				"discountValidityBasedOn": "monthsAfterEndOfInvoiceMonth",
				"discountValidity": 1,
			}
		],
	},
	{
		"name": "odd-total-three-thirds",
		"description": "33.33 / 33.33 / 33.34 percent of a total that does not divide: ERPNext's rows are one off the total.",
		"invoice": "line-discount-percent",
		"postingDate": "2026-03-01",
		"terms": [
			{"paymentTerm": "A", "invoicePortion": 33.33, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 10},
			{"paymentTerm": "B", "invoicePortion": 33.33, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 20},
			{"paymentTerm": "C", "invoicePortion": 33.34, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 30},
		],
	},
	{
		"name": "odd-total-split-50-50",
		"description": "50/50 of an odd total in whole-number money.",
		"invoice": "no-taxes",
		"postingDate": "2026-03-01",
		"terms": TERMS_5050,
		"overrideItems": [{"qty": 1, "rate": 1000001}],
	},
	{
		"name": "no-template",
		"description": "No terms: one row for the whole amount due on the invoice's own due date.",
		"invoice": "multi-rate-exclusive",
		"postingDate": "2026-03-10",
		"dueDate": "2026-04-09",
		"terms": [],
	},
	{
		"name": "no-template-no-due-date",
		"description": "No terms and no due date: one row due on the invoice date.",
		"invoice": "multi-rate-exclusive",
		"postingDate": "2026-03-10",
		"terms": [],
	},
	{
		"name": "advance-reduces-amount",
		"description": "An advance is taken off before the split.",
		"invoice": "advance-and-outstanding",
		"postingDate": "2026-03-10",
		"terms": TERMS_5050,
	},
	{
		"name": "purchase-bill-date-and-write-off",
		"description": "Purchase: the terms count from the supplier's bill date; a write-off is taken off the amount.",
		"invoice": "purchase-write-off-and-paid",
		"postingDate": "2026-03-10",
		"billDate": "2026-03-02",
		"terms": [
			{"paymentTerm": "N30", "invoicePortion": 100, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": 30},
		],
	},
	{
		"name": "purchase-paid-at-once",
		"description": "A purchase invoice paid at once forgets its terms and still gets one row.",
		"invoice": "purchase-write-off-and-paid",
		"postingDate": "2026-03-10",
		"isPaid": True,
		"terms": TERMS_5050,
	},
	{
		"name": "return-has-no-schedule",
		"description": "A return has no payment schedule.",
		"invoice": "sales-return",
		"postingDate": "2026-03-10",
		"terms": TERMS_5050,
	},
	{
		"name": "term-before-invoice-date",
		"description": "A term whose due date falls before the invoice (negative credit days) is moved to the invoice date.",
		"invoice": "no-taxes",
		"postingDate": "2026-03-10",
		"terms": [{"paymentTerm": "P", "invoicePortion": 100, "dueDateBasedOn": "daysAfterInvoiceDate", "creditDays": -5}],
	},
]

ITEM_FIELDS = [
	"qty", "stock_qty", "conversion_factor", "price_list_rate", "margin_type", "margin_rate_or_amount", "rate_with_margin",
	"discount_percentage", "discount_amount", "rate", "amount", "net_rate", "net_amount", "distributed_discount_amount",
	"item_tax_amount", "base_price_list_rate", "base_rate_with_margin", "base_rate", "base_amount", "base_net_rate",
	"base_net_amount",
]
TAX_FIELDS = [
	"tax_amount", "base_tax_amount", "tax_amount_after_discount_amount", "base_tax_amount_after_discount_amount", "total",
	"base_total", "net_amount", "base_net_amount", "rate",
]
TOTAL_FIELDS = [
	"total_qty", "total", "base_total", "net_total", "base_net_total", "total_taxes_and_charges",
	"base_total_taxes_and_charges", "apply_discount_on", "additional_discount_percentage", "discount_amount",
	"base_discount_amount", "grand_total", "base_grand_total", "rounding_adjustment", "base_rounding_adjustment",
	"rounded_total", "base_rounded_total", "total_advance", "outstanding_amount",
]
PURCHASE_TOTAL_FIELDS = [
	"taxes_and_charges_added", "base_taxes_and_charges_added", "taxes_and_charges_deducted", "base_taxes_and_charges_deducted",
]
ENUMS_BACK = {v: k for k, v in {**CHARGE, **CATEGORY}.items()}
ENUMS_BACK.update({"Grand Total": "grandTotal", "Net Total": "netTotal", "Percentage": "percentage", "Amount": "amount"})


def value(v):
	if hasattr(v, "isoformat"):
		return v.isoformat()[:10]
	if isinstance(v, str) and v in ENUMS_BACK:
		return ENUMS_BACK[v]
	return v


def to_doc(case_input, options):
	kind = case_input["kind"]
	purchase = kind == "purchase"
	doc_fields = {
		"doctype": "Purchase Invoice" if purchase else "Sales Invoice",
		"company": COMPANY,
		"posting_date": "2026-03-10",
		"currency": case_input.get("currency", "VND"),
		"conversion_rate": case_input.get("conversionRate", 1),
		"apply_discount_on": "Net Total" if case_input.get("applyDiscountOn") == "netTotal" else "Grand Total",
		"update_outstanding_for_self": 1 if case_input.get("updateOutstandingForSelf", True) else 0,
	}
	for key in (
		"isReturn", "isDebitNote", "returnAgainst", "additionalDiscountPercentage", "discountAmount",
		"isCashOrNonTradeDiscount", "disableRoundedTotal", "writeOffAmount", "paidAmount", "partyAccountCurrency",
	):
		if key in case_input:
			doc_fields[snake(key)] = case_input[key]
	doc_fields.setdefault("party_account_currency", doc_fields["currency"])
	doc_fields["items"] = []
	for row in case_input["items"]:
		out = {snake(k): v for k, v in row.items()}
		if "margin_type" in out and out["margin_type"]:
			out["margin_type"] = out["margin_type"].capitalize()
		out.setdefault("conversion_factor", 1)
		doc_fields["items"].append(out)
	doc_fields["taxes"] = []
	for row in case_input.get("taxes", []):
		out = {snake(k): v for k, v in row.items()}
		out["charge_type"] = CHARGE[row["chargeType"]]
		if out.get("included_in_print_rate") is not None:
			out["included_in_print_rate"] = 1 if out["included_in_print_rate"] else 0
		if "tax_amount" not in out:
			out["tax_amount"] = 0
		if purchase:
			out["category"] = CATEGORY[row.get("category", "total")]
			out["add_deduct_tax"] = "Deduct" if row.get("addDeductTax") == "deduct" else "Add"
		doc_fields["taxes"].append(out)
	doc_fields["advances"] = [{"allocated_amount": a["allocatedAmount"]} for a in case_input.get("advances", [])]
	doc = frappe.get_doc(doc_fields)
	doc.is_return = 1 if case_input.get("isReturn") else 0
	doc.is_debit_note = 1 if case_input.get("isDebitNote") else 0
	return doc


def calculate(case_input, options, run_schedule=None):
	"""Calculates with ERPNext and returns the doc."""
	import erpnext.controllers.taxes_and_totals as tt
	import frappe.model.meta as meta
	import frappe.utils.data as data

	precision = options.get("precision", {"currency": 0, "float": 3})
	method = {"bankers": "Banker's Rounding", "bankersLegacy": "Banker's Rounding (legacy)", "commercial": "Commercial Rounding"}[
		options.get("roundingMethod", "bankers")
	]

	real_get_item_tax_map = tt.get_item_tax_map
	real_system_settings = frappe.get_system_settings
	real_get_single_value = frappe.get_single_value
	real_get_value = frappe.db.get_value
	real_currency_precision = meta.get_currency_precision
	real_get_default = frappe.db.get_default

	def fake_get_item_tax_map(*, doc, tax_template=None, as_json=True):
		item_tax_map = real_get_item_tax_map(doc=doc, tax_template=None, as_json=False)
		for row in TEMPLATES.get(tax_template, []):
			item_tax_map[row["taxType"]] = "N/A" if row.get("notApplicable") else row["taxRate"]
		return json.dumps(item_tax_map) if as_json else item_tax_map

	def fake_system_settings(key=None):
		if key == "rounding_method":
			return method
		return real_system_settings(key)

	def fake_get_single_value(doctype, field=None, *args, **kwargs):
		if doctype == "Accounts Settings" and field == "round_row_wise_tax":
			return 1 if options.get("roundRowWiseTax") else 0
		return real_get_single_value(doctype, field, *args, **kwargs)

	def fake_get_value(doctype, *args, **kwargs):
		if doctype == "Currency" and "smallest_currency_fraction_value" in args:
			return options.get("smallestCurrencyFraction", 0)
		return real_get_value(doctype, *args, **kwargs)

	def fake_get_default(key, *args, **kwargs):
		if key == "float_precision":
			return str(precision["float"])
		return real_get_default(key, *args, **kwargs)

	tt.get_item_tax_map = fake_get_item_tax_map
	frappe.get_system_settings = fake_system_settings
	frappe.get_single_value = fake_get_single_value
	frappe.db.get_value = fake_get_value
	meta.get_currency_precision = lambda: precision["currency"]
	frappe.db.get_default = fake_get_default
	try:
		doc = to_doc(case_input, options)
		assert doc.precision("amount", "items") == precision["currency"], "currency precision patch not applied"
		doc.set_qty_as_per_stock_uom()  # as the selling and buying controllers do before calculating
		tt.calculate_taxes_and_totals(doc)
		if run_schedule:
			run_schedule(doc)
		return doc
	finally:
		tt.get_item_tax_map = real_get_item_tax_map
		frappe.get_system_settings = real_system_settings
		frappe.get_single_value = real_get_single_value
		frappe.db.get_value = real_get_value
		meta.get_currency_precision = real_currency_precision
		frappe.db.get_default = real_get_default


def snapshot(doc, purchase):
	items = []
	for row in doc.items:
		out = {camel(f): value(row.get(f)) for f in ITEM_FIELDS}
		out["itemTaxRate"] = json.loads(row.item_tax_rate) if row.item_tax_rate else {}
		items.append(out)
	taxes = []
	for row in doc.taxes:
		taxes.append({camel(f): value(row.get(f)) for f in TAX_FIELDS})
	totals = {camel(f): value(doc.get(f)) for f in TOTAL_FIELDS}
	if purchase:
		totals.update({camel(f): value(doc.get(f)) for f in PURCHASE_TOTAL_FIELDS})
	details = []
	for d in doc._item_wise_tax_details:
		details.append(
			{
				"itemRow": d.item.idx,
				"taxRow": d.tax.idx,
				"rate": value(d.rate),
				"amount": value(d.amount),
				"taxableAmount": value(d.taxable_amount),
			}
		)
	return {"totals": totals, "items": items, "taxes": taxes, "itemWiseTaxDetails": details}


def schedule_run(case, terms_doc_name):
	"""`validate_invoice_documents_schedule` (payment_schedule.py:341) without its final amount check and party check."""
	from erpnext.accounts.services.payment_schedule import PaymentScheduleService

	def run(doc):
		doc.payment_terms_template = terms_doc_name if case["terms"] else ""
		# Dates are date objects in a loaded document (strings only until it is validated).
		doc.posting_date = getdate(case["postingDate"])
		doc.bill_date = getdate(case["billDate"]) if case.get("billDate") else None
		doc.due_date = getdate(case["dueDate"]) if case.get("dueDate") else None
		doc.payment_schedule = []
		if case.get("isPaid"):
			doc.is_paid = 1
		service = PaymentScheduleService(doc)
		if doc.is_return or (doc.doctype == "Purchase Invoice" and doc.is_paid):
			doc.payment_terms_template = ""
			doc.payment_schedule = []
		if doc.is_return:
			return
		service.validate_payment_schedule_dates()
		service.set_due_date()
		service.set_payment_schedule()
		service.set_due_date()

	return run


def main(out_dir):
	frappe.init(SITE, sites_path=".")
	frappe.connect()
	frappe.set_user("Administrator")
	os.makedirs(out_dir, exist_ok=True)

	invoice_out = []
	by_name = {}
	for c in INVOICE_CASES:
		options = c["options"]
		doc = calculate(c["input"], options)
		purchase = c["input"]["kind"] == "purchase"
		record = {**c, "input": {**c["input"], "itemTaxTemplates": TEMPLATES}, "expected": snapshot(doc, purchase)}
		invoice_out.append(record)
		by_name[c["name"]] = c
	with open(os.path.join(out_dir, "invoice-cases.json"), "w") as handle:
		json.dump(invoice_out, handle, indent=1, ensure_ascii=False)

	# Payment Terms Templates are served from memory too.
	real_get_doc = frappe.get_doc
	memory_templates = {}

	def fake_get_doc(*args, **kwargs):
		if len(args) == 2 and args[0] == "Payment Terms Template" and args[1] in memory_templates:
			return memory_templates[args[1]]
		return real_get_doc(*args, **kwargs)

	schedule_out = []
	for case in SCHEDULE_CASES:
		base = by_name[case["invoice"]]
		invoice_input = {**base["input"]}
		if case.get("overrideItems"):
			invoice_input["items"] = case["overrideItems"]
		if case.get("isReturn") is not None:
			invoice_input["isReturn"] = case["isReturn"]
		name = f"memory-{case['name']}"
		memory_templates[name] = real_get_doc(
			{
				"doctype": "Payment Terms Template",
				"template_name": name,
				"terms": [
					{
						"payment_term": t.get("paymentTerm"),
						"invoice_portion": t.get("invoicePortion"),
						"due_date_based_on": BASIS.get(t.get("dueDateBasedOn")),
						"credit_days": t.get("creditDays") or 0,
						"credit_months": t.get("creditMonths") or 0,
						"discount_type": "Amount" if t.get("discountType") == "amount" else "Percentage",
						"discount": t.get("discount") or 0,
						"discount_validity_based_on": BASIS.get(t.get("discountValidityBasedOn")),
						"discount_validity": t.get("discountValidity") or 0,
					}
					for t in case["terms"]
				],
			}
		)
		frappe.get_doc = fake_get_doc
		try:
			from erpnext.accounts.services.payment_schedule import PaymentScheduleService

			captured = {}

			def run(doc, case=case, name=name, captured=captured):
				schedule_run(case, name)(doc)
				captured["rows"] = [
					{
						camel(f): value(row.get(f))
						for f in (
							"payment_term", "due_date", "invoice_portion", "payment_amount", "base_payment_amount",
							"outstanding", "base_outstanding", "discount_date", "discount_type", "discount",
						)
					}
					for row in doc.get("payment_schedule")
				]
				captured["dueDate"] = value(doc.get("due_date"))
				try:
					PaymentScheduleService(doc).validate_payment_schedule_amount()
					captured["refused"] = None
				except frappe.ValidationError as error:
					captured["refused"] = str(error)
				captured["totals"] = {
					camel(f): value(doc.get(f))
					for f in (
						"grand_total", "base_grand_total", "rounded_total", "base_rounded_total", "total_advance",
						"conversion_rate", "currency", "write_off_amount", "base_write_off_amount",
					)
				}

			calculate(invoice_input, base["options"], run_schedule=run)
		finally:
			frappe.get_doc = real_get_doc
		schedule_out.append(
			{
				"name": case["name"],
				"description": case["description"],
				"kind": invoice_input["kind"],
				"invoice": case["invoice"],
				"postingDate": case["postingDate"],
				"billDate": case.get("billDate"),
				"dueDate": case.get("dueDate"),
				"isPaid": bool(case.get("isPaid")),
				"isReturn": bool(invoice_input.get("isReturn")),
				"terms": case["terms"],
				"totals": captured["totals"],
				"expected": {"rows": captured["rows"], "dueDate": captured["dueDate"], "erpnextRefusesTheTotal": captured["refused"]},
			}
		)
	with open(os.path.join(out_dir, "schedule-cases.json"), "w") as handle:
		json.dump(schedule_out, handle, indent=1, ensure_ascii=False)
	frappe.destroy()
	print(f"{len(invoice_out)} invoice cases, {len(schedule_out)} schedule cases written to {out_dir}")


if __name__ == "__main__":
	main(sys.argv[1])
