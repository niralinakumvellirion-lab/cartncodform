import { Instrument_Sans, Instrument_Serif } from 'next/font/google';

// Marketing site type: Instrument Sans for text, Instrument Serif for big headlines only.
// The admin keeps Polaris fonts.
export const landingFont = Instrument_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  display: 'swap',
});

export const displayFont = Instrument_Serif({
  subsets: ['latin'],
  weight: ['400'],
  display: 'swap',
  variable: '--font-display',
});
