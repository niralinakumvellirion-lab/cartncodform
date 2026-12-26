'use client';
// Phase 110: WhatsApp moved out of Settings into Messages → WhatsApp.
import { Empty, Loading, Page } from '../look';
import { useWhatsAppStatus, WhatsAppSettingsCard } from './WhatsAppSettings';

export default function WhatsAppScreen({ shop }) {
  const wa = useWhatsAppStatus(shop);
  if (wa.data && wa.data.available) return <WhatsAppSettingsCard shop={shop} data={wa.data} reload={wa.reload} setData={wa.setData} />;
  return (
    <Page title="WhatsApp">
      {wa.data === null ? <Loading label="Loading WhatsApp" /> : (
        <Empty title="Not available for your store yet">Shoppers can still share their WhatsApp number in the popup, and you can message them yourself from Customers.</Empty>
      )}
    </Page>
  );
}
