'use client';
import { Suspense } from 'react';
import EmailTemplatesScreen from '../screens/EmailTemplates';

function EmailTemplatesContent() {
  return <EmailTemplatesScreen />;
}

export default function EmailTemplatesPage() {
  return (
    <Suspense fallback={null}>
      <EmailTemplatesContent />
    </Suspense>
  );
}
