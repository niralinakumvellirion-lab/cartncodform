/**
 * Phase 67 — Queue Planning empty state: picture, title, help and one action.
 */
import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlanEmpty, nextFestival, addDaysStr } from '../app/admin/queue/QueueScreen';

describe('helpers', () => {
  it('nextFestival: first one on or after today', () => {
    const list = [
      { name: 'Diwali', date: '2026-11-08' },
      { name: 'New Year', date: '2027-01-01' },
      { name: 'Christmas', date: '2026-12-25T00:00:00Z' },
    ];
    expect(nextFestival(list, '2026-12-03').name).toBe('Christmas');
    expect(nextFestival(list, '2026-12-25').name).toBe('Christmas');
    expect(nextFestival(list, '2027-02-01')).toBeNull();
    expect(nextFestival(null, '2026-12-03')).toBeNull();
  });
  it('addDaysStr crosses months and years', () => {
    expect(addDaysStr('2026-12-03', 1)).toBe('2026-12-04');
    expect(addDaysStr('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('PlanEmpty', () => {
  it('planned: picture, title, help and the action', () => {
    const onClick = jest.fn();
    render(<PlanEmpty kind="planned" action={{ label: 'Plan for Christmas', onClick }} />);
    const box = screen.getByTestId('plan-empty');
    expect(box.querySelector('svg')).not.toBeNull();
    expect(screen.getByText('Nothing planned yet')).toBeInTheDocument();
    expect(screen.getByText(/Pick a date on the calendar/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Plan for Christmas' }));
    expect(onClick).toHaveBeenCalled();
  });
  it('sent: no action', () => {
    render(<PlanEmpty kind="sent" action={null} />);
    expect(screen.getByText('Nothing sent yet')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('the old grey line and emoji are gone', () => {
    const src = fs.readFileSync(path.join(__dirname, '../app/admin/queue/QueueScreen.jsx'), 'utf8');
    expect(src).not.toContain("'No scheduled notifications.'");
    expect(src).not.toContain('📋');
    expect(src).toContain('<PlanEmpty kind=');
  });
});
