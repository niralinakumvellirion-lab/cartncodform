'use client';

import { useState, useEffect, useRef } from 'react';
import InlineStyle from '../../components/InlineStyle';
import { apiGet } from '../../../lib/api';
import { Button, Seg } from '../look';

const DEBOUNCE_MS = 300;

// Where a queued/sent notification's click-through should land. Controlled
// entirely by the parent via `value`/`onChange` — this component holds no
// copy of targetType/productId/productHandle/productTitle in its own
// state, only transient UI state (search term, fetched lists, loading/
// error flags), so it can't drift from whatever the parent is about to
// save.
export function ProductPicker({ shop, value, onChange }) {
  const targetType = value?.targetType || 'home';
  const selectedProductId = value?.productId || '';
  const selectedProductTitle = value?.productTitle || '';

  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(false);
  const [productsError, setProductsError] = useState('');
  const hasLoadedRef = useRef(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState(null); // null = not searching
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const debounceRef = useRef(null);
  const [changing, setChanging] = useState(false); // the list is open again although a product is picked

  function loadProducts() {
    setProductsLoading(true);
    setProductsError('');
    apiGet(`/api/stores/${shop}/products`)
      .then((data) => {
        setProducts(Array.isArray(data) ? data : []);
        hasLoadedRef.current = true;
      })
      .catch((err) => {
        setProductsError(err.message || "Couldn't load products — try again");
      })
      .finally(() => setProductsLoading(false));
  }

  // Load the full product list once, the first time this picker is
  // switched to "A product", not on mount, so opening an
  // editor that stays on "Your store" never hits the products endpoint.
  useEffect(() => {
    if (targetType === 'product' && !hasLoadedRef.current && !productsLoading) {
      loadProducts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetType, shop]);

  function runSearch(term) {
    setSearchLoading(true);
    setSearchError('');
    apiGet(`/api/stores/${shop}/products?q=${encodeURIComponent(term)}`)
      .then((data) => setSearchResults(Array.isArray(data) ? data : []))
      .catch((err) => setSearchError(err.message || "Couldn't load products — try again"))
      .finally(() => setSearchLoading(false));
  }

  // Debounced search — 300ms after the user stops typing, and only when
  // there's a non-empty term; clearing the box drops back to the
  // already-loaded full list rather than re-fetching it.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const term = searchTerm.trim();
    if (!term) {
      setSearchResults(null);
      setSearchLoading(false);
      setSearchError('');
      return;
    }
    // Loading starts here, not when runSearch's own setTimeout callback
    // fires — otherwise the empty-results UI ("No products match that
    // search.") flashes for the whole debounce window before the fetch
    // even starts, since isSearching is already true from searchTerm.
    setSearchLoading(true);
    setSearchError('');
    debounceRef.current = setTimeout(() => runSearch(term), DEBOUNCE_MS);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, shop]);

  const isSearching = searchTerm.trim().length > 0;
  const displayList = isSearching ? (searchResults || []) : products;
  const listLoading = isSearching ? searchLoading : productsLoading;
  const listError = isSearching ? searchError : productsError;

  function selectHome() {
    onChange({ targetType: 'home', productId: '', productHandle: '', productTitle: '' });
  }
  function selectProductTab() {
    // Preserve any product already picked in this editing session — just
    // flips which mode is showing, doesn't discard the selection.
    onChange({
      targetType: 'product',
      productId: value?.productId || '',
      productHandle: value?.productHandle || '',
      productTitle: value?.productTitle || '',
    });
  }
  function pickProduct(p) {
    onChange({
      targetType: 'product',
      productId: String(p.id),
      productHandle: p.handle,
      productTitle: p.title,
    });
    setChanging(false);
  }
  function retry() {
    if (isSearching) {
      runSearch(searchTerm.trim());
    } else {
      loadProducts();
    }
  }

  const picked = selectedProductId ? products.find((p) => String(p.id) === String(selectedProductId)) : null;
  const open = targetType === 'product' && (!selectedProductId || changing);

  return (
    <div className="lo-f" role="group" aria-label="Opens">
      <InlineStyle css={CSS} />
      A tap opens
      <div>
        <Seg label="A tap opens" value={targetType} list={[['home', 'Your store'], ['product', 'A product']]}
          onChange={(v) => { setChanging(false); if (v === 'home') selectHome(); else selectProductTab(); }} />
      </div>
      {targetType === 'product' && selectedProductId && !changing ? (
        <div className="pk-now">
          {picked && picked.imageUrl ? <img src={picked.imageUrl} alt="" onError={(e) => { e.target.style.display = 'none'; }} /> : null}
          <span>{selectedProductTitle || (picked && picked.title) || 'Your product'}</span>
          <button type="button" className="lo-a" onClick={() => setChanging(true)}>Change</button>
        </div>
      ) : null}
      {open ? (
        <div className="pk">
          <input type="text" aria-label="Search products" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Search products" />
          <div className="pk-l">
            {listLoading ? <div className="pk-w" role="status" aria-label="Loading products"><div className="lo-wr" /><div className="lo-wr" /><div className="lo-wr" /></div>
              : listError ? <div className="pk-e"><span>Your products could not be loaded.</span><Button kind="l" small onClick={retry}>Try again</Button></div>
                : !displayList.length ? <div className="pk-e">{isSearching ? 'No products match that search.' : 'No products found.'}</div>
                  : displayList.map((p) => (
                    <button type="button" key={p.id} aria-pressed={String(p.id) === String(selectedProductId)} onClick={() => pickProduct(p)}>
                      {p.imageUrl ? <img src={p.imageUrl} alt="" onError={(e) => { e.target.style.display = 'none'; }} /> : null}
                      <span>{p.title}</span>
                    </button>
                  ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

const CSS = `
.pk,.pk-now{border:1px solid #D6D3CE;border-radius:12px;font-weight:400;overflow:hidden}
.pk>input{display:block;width:100%;height:42px;padding:0 14px;border:0;border-bottom:1px solid #EFEDE9;background:none;outline-offset:-2px!important;font-size:14px}.pk>input::placeholder{color:#A8A29E}
.pk-l{max-height:232px;overflow-y:auto}.pk-l button{display:flex;align-items:center;gap:11px;width:100%;min-height:48px;padding:6px 14px;outline-offset:-2px!important}.pk-l button:hover{background:#F4F3F0}.pk-l button span,.pk-now span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pk img{flex:none;width:34px;height:34px;border-radius:9px;object-fit:cover}.pk-now img{flex:none;width:34px;height:34px;border-radius:9px;object-fit:cover}
.pk-w{display:grid;gap:18px;padding:18px 14px}.pk-w .lo-wr{width:55%}.pk-e{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:52px;padding:8px 14px;color:#57534E}
.pk-now{display:flex;align-items:center;gap:11px;min-height:48px;padding:6px 14px;font-weight:500}
@media (max-width:759px){.pk>input{font-size:16px}}
`;
