// Range lookup happens only on submit. Never send the password, account or full digest.
export async function checkNewPassword(value: string, request: typeof fetch = fetch) {
  if (Array.from(value.trim()).length < 12)
    throw Error('استخدم ١٢ حرفًا على الأقل، ويفضل عبارة طويلة وفريدة.');
  let compromised = false;
  try {
    const bytes = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(value));
    const hex = Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
    const response = await request('https://api.pwnedpasswords.com/range/' + hex.slice(0, 5), {
      headers: { 'Add-Padding': 'true' },
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error();
    const lines = (await response.text()).trim().split(/\r?\n/);
    for (const line of lines) {
      if (!/^[A-F0-9]{35}:\d+$/i.test(line)) throw Error();
      if (line.slice(0, 35).toUpperCase() === hex.slice(5) && Number(line.slice(36)) > 0)
        compromised = true;
    }
  } catch {
    throw Error('تعذّر فحص كلمة المرور. لم يتم حفظها. حاول مرة أخرى بعد قليل.');
  }
  if (compromised) throw Error('كلمة المرور دي ظهرت في تسريبات سابقة. اختار عبارة مختلفة وفريدة.');
}
