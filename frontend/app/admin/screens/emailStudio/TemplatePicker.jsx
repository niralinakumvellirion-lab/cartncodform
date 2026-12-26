'use client';
import { Button, Empty, Icon, Seg } from '../../look';
import { TYPE_LABELS, VALID_TYPES } from './lib';

const FILTERS = [['all', 'All'], ...VALID_TYPES.map((k) => [k, TYPE_LABELS[k]])];

/** The seller's templates, one line each. Pressing one shows it on the right; pressing the chosen one again opens its words. */
export default function TemplatePicker({
  templates, selectedId, isNew, filter, colour,
  onFilterChange, onSelect, onOpen,
  confirmDel, setConfirmDel, onDelete, deleting,
}) {
  const filtered = filter === 'all' ? templates : templates.filter((t) => t.type === filter);
  return (
    <div className="es-tl">
      <Seg label="Kind of template" value={filter} list={FILTERS} onChange={onFilterChange} />
      {filtered.length === 0 && !isNew ? <Empty title={templates.length ? 'No templates of this kind' : 'No templates yet'} /> : (
        <ul data-testid="template-list">
          {isNew ? (
            <li className="lo-ro is-now">
              <div className="lo-rw">
                <span className="lo-sq t-look"><Icon name="mail" /></span>
                <button type="button" className="lo-nm" aria-pressed onClick={onOpen}>New template</button>
                <span className="lo-ch is-wait es-st1">Not saved</span>
              </div>
            </li>
          ) : null}
          {filtered.map((t) => {
            const on = !isNew && t._id === selectedId;
            if (on && confirmDel) {
              return (
                <li key={t._id} className="lo-ro is-now es-de">
                  <b>Delete this template?</b>
                  <Button kind="l" small onClick={() => setConfirmDel(false)}>Cancel</Button>
                  <Button kind="bad" small disabled={deleting} onClick={onDelete}>{deleting ? 'Deleting…' : 'Yes, delete'}</Button>
                </li>
              );
            }
            return (
              <li key={t._id} className={`lo-ro${on ? ' is-now' : ''}`}>
                <div className="lo-rw">
                  <span className="lo-sq t-look" style={{ '--c': t.color || colour || undefined }}><Icon name="mail" /></span>
                  <button type="button" className="lo-nm" aria-pressed={on} onClick={() => (on ? onOpen() : onSelect(t))}>{t.name}</button>
                  <span className="es-su">{t.subject}</span>
                  <span className="lo-co">{TYPE_LABELS[t.type] || t.type}</span>
                  {on ? <button type="button" className="lo-xx" aria-label="Delete" title="Delete" onClick={() => setConfirmDel(true)}><Icon name="bin" /></button> : <i />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
