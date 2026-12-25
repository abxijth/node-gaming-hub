/**
 * Open a placeholder during the staff click (before the async database update).
 * Browsers often block tabs opened only after an awaited request. No customer
 * message is visible until the server confirms the status transition.
 */
export function prepareConfirmationWhatsApp(hasCustomerNumber: boolean) {
  const tab = hasCustomerNumber ? window.open('about:blank', '_blank') : null;
  if (tab) {
    tab.opener = null;
    tab.document.title = 'Confirming booking…';
    if (tab.document.body) tab.document.body.textContent = 'Confirming booking…';
  }
  return {
    open(url: string | null): boolean {
      if (!url || !tab || tab.closed) return false;
      tab.location.replace(url);
      return true;
    },
    cancel(): void {
      if (tab && !tab.closed) tab.close();
    },
  };
}
