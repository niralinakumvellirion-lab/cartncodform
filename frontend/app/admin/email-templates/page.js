'use client';
import { Suspense } from 'react';
import { AppProvider } from '@shopify/polaris';
import EmailTemplatesScreen from '../screens/EmailTemplates';
import '@shopify/polaris/build/esm/styles.css';

function EmailTemplatesContent() {
  return (
    <AppProvider i18n={{}}>
      <EmailTemplatesScreen />
    </AppProvider>
  );
}

export default function EmailTemplatesPage() {
  return (
    <Suspense fallback={null}>
      <EmailTemplatesContent />
    </Suspense>
  );
}
