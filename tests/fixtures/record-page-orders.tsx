import { useState, type ReactElement } from 'react';
import { CalendarClock, Printer } from 'lucide-react';

import { RecordPage } from '../../client/components/record-page/record-page';
import { Input } from '../../client/components/ui/input';
import { Label } from '../../client/components/ui/label';

// The fixture type's record page (tests/fixtures/record-page.tsx): a type page as a real one would be, with its form
// state lifted. Labels are plain Vietnamese text: the fixture's own copy, not application wording.
export default function FixtureOrdersPage(): ReactElement {
  const [note, setNote] = useState(
    'Giao trước 10 giờ sáng, gọi trước cho thủ kho',
  );
  const [dirty, setDirty] = useState(false);
  return (
    <RecordPage
      type='orders'
      recordId='r1'
      recordHref={(id) => `/fixture/orders/${id}`}
      list={{ label: 'Đơn bán hàng', to: '/fixture/orders' }}
      dirty={dirty}
      onSave={async () => setDirty(false)}
      onDiscard={() => setDirty(false)}
      fieldLabel={(field) =>
        ({ deliveryDate: 'Ngày giao', salary: 'Lương', stock: 'Tồn kho' })[
          field
        ] ?? field
      }
      summary={() => [
        { label: 'Khách hàng', value: 'Công ty TNHH Thép Hoà Phát Hưng Yên' },
        { label: 'Tổng tiền', value: '125.400.000 ₫' },
        { label: 'Ngày giao', value: '28/11/2026' },
      ]}
      quickActions={() => [
        { key: 'print', label: 'In', icon: Printer, onSelect: () => {} },
        {
          key: 'remind',
          label: 'Hẹn nhắc',
          icon: CalendarClock,
          onSelect: () => {},
        },
      ]}
      tabs={[
        {
          value: 'details',
          label: 'Thông tin chung',
          fields: ['customer'],
          content: (page) => (
            <div className='grid gap-4 p-4 md:grid-cols-2'>
              <div className='grid gap-2'>
                <Label htmlFor='fixture-note'>Ghi chú giao hàng</Label>
                <Input
                  id='fixture-note'
                  value={note}
                  readOnly={!page.editable}
                  onChange={(event) => {
                    setNote(event.target.value);
                    setDirty(true);
                  }}
                />
              </div>
              <div className='grid gap-2'>
                <Label htmlFor='fixture-customer'>Khách hàng</Label>
                <Input
                  id='fixture-customer'
                  defaultValue='Công ty TNHH Thép Hoà Phát Hưng Yên'
                  readOnly
                />
              </div>
            </div>
          ),
        },
        {
          value: 'lines',
          label: 'Hàng hoá',
          fields: ['lines'],
          content: <p className='p-4'>Bảng dòng hàng của loại chứng từ.</p>,
        },
        {
          value: 'terms',
          label: 'Điều khoản thanh toán',
          fields: ['paymentTerms'],
          content: <p className='p-4'>Điều khoản.</p>,
        },
        {
          value: 'delivery',
          label: 'Giao nhận',
          content: <p className='p-4'>Giao nhận.</p>,
        },
      ]}
    />
  );
}
