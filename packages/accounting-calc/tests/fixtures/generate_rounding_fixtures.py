"""
Regenerates rounding-cases.json: Frappe's own `rounded()` on a table of values, three rounding methods, three precisions.

Run like generate_erpnext_fixtures.py (see there): copy into the bench container and run from its `sites` folder; the
directory /tmp/fixtures-out must exist. Nothing is saved in ERPNext.
"""

import json
import random

import frappe
from frappe.utils.data import rounded

random.seed(7)
vals = [
	0.5, 1.5, 2.5, 3.5, -0.5, -1.5, -2.5, 0.125, 0.135, 2.675, 1.005, 1.015, 1.025, 10.075, 0.285, 1234567.5, 1234568.5,
	0.045, 0.055, 99.995, -99.995, 1e-7, 0.0, 1e15 + 0.5, 12.345, 12.355, 8.325, 8.335, 19.99 * 3, 4.35 * 7,
	33333 * 0.08, 0.1 + 0.2, 100.0 * 1.1, 2.5 * 0.5,
]
for _ in range(60):
	vals.append(round(random.uniform(-100000, 100000), random.choice([1, 2, 3, 4, 6])))
for _ in range(30):
	vals.append(random.randint(-5000, 5000) / random.choice([2, 4, 8, 10, 20, 40, 200]))

out = []
frappe.init("erpnext.localhost", sites_path=".")
frappe.connect()
for method, key in (
	("Banker's Rounding", "bankers"),
	("Banker's Rounding (legacy)", "bankersLegacy"),
	("Commercial Rounding", "commercial"),
):
	for precision in (0, 2, 3):
		for v in vals:
			out.append({"method": key, "precision": precision, "value": v, "expected": rounded(v, precision, method)})
frappe.destroy()
with open("/tmp/fixtures-out/rounding-cases.json", "w") as handle:
	json.dump(out, handle)
print(len(out))
