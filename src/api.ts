export async function api(path: string, init: RequestInit = {}) {
  const r = await fetch('/api/' + path, { ...init, headers: { 'content-type': 'application/json', ...init.headers, 'x-key': localStorage.getItem('key') || '', 'x-init': (window as any).Telegram?.WebApp?.initData || '' } });
  const data = await r.json().catch(() => ({ error: 'Сервер не отвечает, попробуй ещё раз' }));
  if (!r.ok) throw new Error(data.error);
  return data;
}

// Сжимаем перед загрузкой: лёгкие картинки быстрее открываются в Telegram
export async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  for (let side = 1280; side > 400; side *= 0.8) {
    const k = Math.min(1, side / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    const x = c.getContext('2d')!;
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.82));
    if (blob && blob.size <= 1_500_000) return blob;
  }
  throw new Error('Не получилось сжать картинку');
}
