'use client';
// Phase 110: WhatsApp moved out of Settings into Messages → WhatsApp.
import { useWhatsAppStatus, WhatsAppSettingsCard } from './WhatsAppSettings';

const page = { maxWidth: 960, margin: '0 auto', padding: '24px 20px',
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' };
const card = { background: '#fff', border: '1px solid #e5e7eb', borderRadius: 12, padding: 20 };

export default function WhatsAppScreen({ shop }) {
  const wa = useWhatsAppStatus(shop);
  return (
    <div style={page}>
      <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#1a1a1a' }}>WhatsApp</h1>
      <p style={{ margin: '4px 0 16px', fontSize: 14, color: '#616161' }}>
        Send order updates and cart reminders from your own WhatsApp Business number. Meta bills you for each message.
      </p>
      {wa.data === null ? (
        <div style={{ ...card, fontSize: 14, color: '#616161' }}>Loading…</div>
      ) : wa.data.available ? (
        <div style={card}>
          <WhatsAppSettingsCard shop={shop} data={wa.data} reload={wa.reload} setData={wa.setData} />
        </div>
      ) : (
        <div style={{ ...card, fontSize: 14, color: '#303030', lineHeight: 1.5 }}>
          WhatsApp sending is in early access and isn’t on for your store yet. Shoppers can still share their
          WhatsApp number in the popup, and you can message them yourself from Customers.
        </div>
      )}
    </div>
  );
}
