import { Instrument_Sans, Inter_Tight } from 'next/font/google';

// Marketing site type: Instrument Sans for text, Inter Tight for headlines and big numbers.
// The admin keeps Polaris fonts.
export const landingFont = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
});

export const displayFont = Inter_Tight({
  subsets: ['latin'],
  weight: ['500', '600'],
  display: 'swap',
  variable: '--font-display',
});
