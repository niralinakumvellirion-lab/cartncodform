/**
 * @jest-environment jsdom
 *
 * Phase 38 — a lehenga choli on the size-finder avatar: a cropped choli and a floor-length flared skirt
 * (was a short sleeveless dress with the whole photo — face and background — stretched over it). The skirt
 * takes its fabric from the photo's lower half; the choli is one colour read from the blouse area, skin left out.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const SCRIPT = fs.readFileSync(path.resolve(__dirname, '../../extensions/cartncodform-embed/assets/ccf-size.js'), 'utf8');
const IMG = 'https://cdn.shopify.com/s/files/1/x/files/choli.jpg?v=1';

let api;
beforeAll(() => {
  document.body.innerHTML = '';
  // eslint-disable-next-line no-new-func
  new Function(SCRIPT)();
  api = window.__ccfSizeFinder;
});

function figure(kind, fit = 0, image = IMG) {
  const host = document.createElement('div');
  host.innerHTML = api.figureSvg(150, 40, 'average', 260, { kind, image, fit }, 'women');
  document.body.appendChild(host);
  return host;
}

describe('which products are lehengas', () => {
  test.each([
    ['Muslin Cotton Navratri Lehenga Choli with Mirror Work and Stylish Print'],
    ['Purple Georgette Navratri Chaniya Choli 290783'],
    ['Bridal Ghagra Choli'],
    ['Silk Lehnga Set'],
  ])('%s → lehenga', (title) => {
    expect(api.garmentKind(title, '', '')).toBe('lehenga');
  });
  test('other clothes keep their shape', () => {
    expect(api.garmentKind('Floral Maxi', 'Dresses', '')).toBe('dress');
    expect(api.garmentKind('Anarkali Kurta Set', '', '')).toBe('dress');
    expect(api.garmentKind('Pleated midi', '', 'skirt')).toBe('skirt');
    expect(api.garmentKind('Banarasi Silk Saree', '', '')).toBe('saree');
  });
});

describe('the lehenga on the avatar', () => {
  test('two parts (choli + skirt); the skirt reaches the feet', () => {
    const g = figure('lehenga').querySelector('.ccf-sf-garment');
    expect(g.getAttribute('data-kind')).toBe('lehenga');
    expect(g.getAttribute('data-cut')).toBe('women');
    const fills = [...g.querySelectorAll('path')].filter((p) => /url\(#ccfsffab/.test(p.getAttribute('fill') || ''));
    expect(fills).toHaveLength(2);
    const skirt = fills[1].getAttribute('d');
    expect(skirt).toMatch(/151\.5/); // hem near the feet (viewBox height 160)
  });

  test('the skirt uses the lower half of the photo, not the whole photo', () => {
    const host = figure('lehenga');
    const pats = host.querySelectorAll('pattern');
    const skirtImg = pats[1].querySelector('image');
    expect(skirtImg.getAttribute('preserveAspectRatio')).toBe('none');
    // crop [0.2, 0.5, 0.6, 0.42] → y = -0.5 / 0.42
    expect(Number(skirtImg.getAttribute('y'))).toBeCloseTo(-0.5 / 0.42, 3);
    expect(Number(skirtImg.getAttribute('height'))).toBeCloseTo(1 / 0.42, 3);
  });

  test('the choli asks for its colour from the photo until it is known', () => {
    const host = figure('lehenga');
    const choli = host.querySelectorAll('pattern')[0];
    expect(choli.getAttribute('data-ccf-solid')).toContain(IMG);
  });

  test('a colour already read paints the choli solid (no photo on it)', () => {
    api._solidColours[IMG + '|0.38,0.34,0.24,0.16'] = 'rgb(232,224,208)';
    const host = figure('lehenga');
    const choli = host.querySelectorAll('pattern')[0];
    expect(choli.hasAttribute('data-ccf-solid')).toBe(false);
    expect(choli.querySelector('image')).toBeNull();
    expect(choli.querySelector('rect').getAttribute('fill')).toBe('rgb(232,224,208)');
    delete api._solidColours[IMG + '|0.38,0.34,0.24,0.16'];
  });

  test('sizes still change the fit (narrower / wider) with the same scale as other clothes', () => {
    const g = (f) => figure('lehenga', f).querySelector('.ccf-sf-garment');
    expect(g(-1).getAttribute('data-fx')).toBe('0.940');
    expect(g(0).getAttribute('data-fx')).toBe('1.000');
    expect(g(1).getAttribute('data-fx')).toBe('1.075');
    expect(figure('lehenga', -1).querySelector('.ccf-sf-pull')).not.toBeNull();
    expect(figure('lehenga', 1).querySelector('.ccf-sf-fold')).not.toBeNull();
  });

  test('no photo: plain fabric colour, nothing broken', () => {
    const host = figure('lehenga', 0, '');
    expect(host.querySelectorAll('pattern image')).toHaveLength(0);
    expect(host.querySelector('pattern').hasAttribute('data-ccf-solid')).toBe(false);
  });
});

describe('skin is left out of the choli colour', () => {
  test.each([[224, 172, 140], [198, 134, 100], [141, 85, 60]])('skin %p', (r, g, b) => {
    expect(api.isSkin(r, g, b)).toBe(true);
  });
  test.each([[240, 232, 214], [200, 30, 60], [40, 60, 160], [230, 200, 40], [230, 120, 30], [20, 20, 20]])('fabric %p', (r, g, b) => {
    expect(api.isSkin(r, g, b)).toBe(false);
  });
});
