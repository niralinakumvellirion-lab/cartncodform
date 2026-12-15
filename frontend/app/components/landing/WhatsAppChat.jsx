import { WhatsAppIcon } from './whatsapp';
import { Card } from './previews';

// The two automatic WhatsApp messages (phase W3), worded exactly like the templates in
// backend/utils/whatsappTemplates.js with example values from the page's own mocks.
// A test fills the backend template bodies with these `vars` and compares the text.
export const WA_FOOTER = 'Reply STOP to unsubscribe';

export const WA_MESSAGES = {
  order_confirmation: {
    vars: ['Priya', '#1043', 'My store', '₹2,499.00'],
    text: 'Hi Priya, thank you for your order #1043 from My store. Your order total is ₹2,499.00. We have received your order and are getting it ready.',
    time: '9:12',
  },
  abandoned_cart: {
    vars: ['Priya', 'Muslin cotton lehenga choli', 'My store', 'my-store.in/cart'],
    text: 'Hi Priya, you left Muslin cotton lehenga choli in your cart at My store. You can finish your order here: my-store.in/cart (your items are saved).',
    time: '19:30',
  },
};

export default function WhatsAppChat({ kind, className = '' }) {
  const m = WA_MESSAGES[kind];
  return (
    <Card className={`overflow-hidden ${className}`}>
      <div className="flex items-center gap-2.5 border-b border-stone-200 px-4 py-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#DDE7DF] text-[12px] font-medium text-[#1E3B33]">M</span>
        <span className="min-w-0 leading-tight">
          <span className="block whitespace-nowrap text-[13px] font-medium text-stone-900">My store</span>
          <span className="flex items-center gap-1 whitespace-nowrap text-[11px] text-[#128C7E]">
            <WhatsAppIcon className="h-3 w-3" />
            WhatsApp
          </span>
        </span>
      </div>
      <div className="bg-[#EFEAE2] p-3">
        <div className="max-w-[94%] rounded-lg rounded-tl-none bg-white px-3 py-2 text-[12px] leading-relaxed text-stone-800 shadow-sm">
          <p>{m.text}</p>
          <p className="mt-1.5 text-[10.5px] text-stone-500">{WA_FOOTER}</p>
          <p className="text-right text-[10px] text-stone-400">{m.time}</p>
        </div>
      </div>
    </Card>
  );
}
