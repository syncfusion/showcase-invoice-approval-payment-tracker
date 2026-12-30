// The Syncfusion Grid uses Enter to move to the next row, and when Tab reaches a cell it can mark the cell without moving
// the browser's focus into it. Either way a button in the row would never be pressed from the keyboard. This presses it.
export function pressButtonsInGridRows() {
  document.addEventListener('keydown', event => {
    if ((event.key !== 'Enter' && event.key !== ' ') || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !(event.target instanceof Element)) return;
    const own = event.target.closest<HTMLElement>('button, a[href]');
    if (own && !own.closest('.e-rowcell')) return; // the pager, or anything outside a grid
    const marked = event.target.closest('.e-grid')?.querySelector('.e-rowcell.e-focused, .e-rowcell.e-focus, .e-rowcell:has(> .e-focused)');
    const button = own ?? (event.target.matches('input, textarea, select') ? null : marked?.querySelector<HTMLElement>('button:not(:disabled), a[href]'));
    if (!button) return;
    event.preventDefault(); event.stopPropagation(); button.click();
  }, true);
}
