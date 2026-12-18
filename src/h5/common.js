// Shared by the H5 adapters. The host owns tab state across fresh iframe documents.
(() => {
  const h5 = window.mrqH5;
  const shapes = {
    wallet: '<path d="M20 8V5a1 1 0 0 0-1.25-1L5 7.1A2.6 2.6 0 0 0 3 9.6V18a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1H4M21 12h-4a2 2 0 0 0 0 4h4"/>',
    order: '<path d="M4 21V3h16v18l-4-2-4 2-4-2zM8 7h8m-8 4h8m-8 4h4"/>',
    history: '<path d="M3 10a9 9 0 1 1 2 8M3 5v5h5M12 7v5l4 2.5"/>',
    shield: '<path d="M12 2 3.8 5.5V11c0 4.3 3.3 8.2 8.2 11 4.9-2.8 8.2-6.7 8.2-11V5.5zM12 8v4.5m0 3v.2"/>',
    person: '<circle cx="12" cy="7.5" r="4.5"/><path d="M3.5 21a8.6 8.6 0 0 1 17 0"/>',
    plus: '<path d="M4 12h16M12 4v16"/>',
    close: '<path d="m5 5 14 14M19 5 5 19"/>',
    copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>',
    arrow: '<path d="M2 12h20m-7-7 7 7-7 7"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    back: '<path d="M21 12H3m7 7-7-7 7-7"/>',
    filter: '<path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
    eye: '<path d="M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3.5"/>',
    hidden: '<path d="M2 3l20 18M4.8 7.9C3.1 9.7 2 12 2 12s3.7 7 10 7c1.8 0 3.4-.4 4.7-1.2M9 5.5A10 10 0 0 1 12 5c6.3 0 10 7 10 7s-.6 1.3-2.2 3M9 10a3.6 3.6 0 0 0 5 5"/>',
    coins: '<ellipse cx="9" cy="5" rx="6.5" ry="2.75"/><path d="M2.5 5v12c0 2 3 2.9 6.5 2.9m-6.5-11C2.5 11 6 12 10 11.8m-7.5 1c0 1.6 3 3 6.5 3M15.5 5v4"/><ellipse cx="16.5" cy="14" rx="5" ry="2.5"/><path d="M11.5 14v4.5a5 2.5 0 0 0 10 0V14"/>',
    clipboard: '<rect x="8.5" y="2" width="7" height="4" rx="1.5"/><path d="M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 10h8m-8 4h8m-8 4h4"/>',
    cart: '<path d="M1 2h3l3 14h12l3-10H5m8 2.5v5m-2.5-2.5h5"/><circle cx="8.5" cy="20" r="1.45"/><circle cx="18" cy="20" r="1.45"/>',
    income: '<circle cx="12" cy="12" r="10"/><path d="M12 17V7m-4.5 4.5L12 7l4.5 4.5"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M8.7 9a3.3 3.3 0 1 1 5.1 2.7c-1.3.9-1.8 1.2-1.8 2.5m0 3v.1"/>',
    lock: '<rect x="4" y="10" width="16" height="12" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3m-5 5v2"/>',
    link: '<path d="M14 4a5 5 0 0 1 7 7l-4 4a5 5 0 0 1-7-1M10 20a5 5 0 0 1-7-7l4-4a5 5 0 0 1 7 1"/>'
  };
  h5.icon = name => `<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`;
  // LAN HTTP previews have getRandomValues but may lack randomUUID.
  if (!crypto.randomUUID) {
    crypto.randomUUID = () => {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = bytes[6] & 15 | 64;
      bytes[8] = bytes[8] & 63 | 128;
      const hex = Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('');
      return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
    };
  }
})();
