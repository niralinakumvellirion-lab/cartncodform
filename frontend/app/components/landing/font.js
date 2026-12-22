import localFont from 'next/font/local';
import styles from './font.module.css';

// Marketing site type: Instrument Sans for text, Inter Tight for headlines and big numbers.
// The admin keeps Polaris fonts.
//
// The files are in ./fonts, not fetched from Google: Google Fonts sometimes answers with links Next 14
// cannot read, and the build failed at random (phase 147). Each file is a variable font, so one file
// holds every weight. next/font needs every value below written out as a literal.
export const landingFont = localFont({
  src: './fonts/InstrumentSans-latin.woff2',
  weight: '400 600',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  fallback: ['Instrument Sans Fallback'],
  declarations: [{
    prop: 'unicode-range',
    value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  }],
});

const interTight = localFont({
  src: './fonts/InterTight-latin.woff2',
  weight: '500 600',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: false,
  variable: '--font-inter-tight',
  declarations: [{
    prop: 'unicode-range',
    value: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
  }],
});

// The ₹ in headline prices is in this file. (Instrument Sans has no ₹ at all: text prices use the fallback's.)
const interTightExt = localFont({
  src: './fonts/InterTight-latin-ext.woff2',
  weight: '500 600',
  style: 'normal',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  fallback: ['Inter Tight Fallback'],
  variable: '--font-inter-tight-ext',
  declarations: [{
    prop: 'unicode-range',
    value: 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
  }],
});

// --font-display (Tailwind's font-display) = Inter Tight, its ₹ file, then the fallback.
export const displayFont = {
  variable: `${interTight.variable} ${interTightExt.variable} ${styles.display}`,
};
