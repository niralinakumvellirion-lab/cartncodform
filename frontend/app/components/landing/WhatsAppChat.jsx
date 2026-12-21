// The two automatic WhatsApp messages (phase W3), worded exactly like the templates in
// backend/utils/whatsappTemplates.js with example values. The landing page shows them as the shopper gets them;
// a test fills the backend template bodies with these `vars` and compares the text.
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
