export type InviteResult = 'sent' | 'registered' | 'limited' | 'mail_failed' | 'unavailable' | 'denied';
export function inviteStatus(status: unknown): InviteResult {
  switch (status) {
    case 'sent':
    case 'registered':
    case 'limited':
    case 'mail_failed':
    case 'denied':
      return status;
    default:
      return 'unavailable';
  }
}
export const invitationNotice: Record<InviteResult, string> = {
  sent: 'تم إرسال الدعوة. العضو يفتح الرابط ويختار كلمة مروره.',
  registered: 'البريد له حساب مؤكّد. يقدر يدخل بكلمة مروره الحالية، أو يستخدم «نسيت كلمة المرور؟».',
  limited: 'وصلنا للحد المسموح لإرسال البريد. جرّب إعادة الدعوة لاحقًا.',
  mail_failed: 'تعذّر إرسال الدعوة. راجع عنوان البريد وإعدادات الإرسال، ثم أعد الدعوة من صفحة الفريق.',
  unavailable: 'لم نقدر نؤكّد إرسال الدعوة. راجع البريد قبل إعادة الإرسال من صفحة الفريق.',
  denied: 'تعذّر إرسال الدعوة. تأكد إن العضو نشط وإن حسابك مدير.',
};
export function automaticInvite(
  p: { action?: string; newMember?: boolean; member?: { active?: number; email?: string } },
  tour: boolean,
) {
  return !tour && p.action === 'member' && p.newMember && p.member?.active === 1
    ? p.member.email?.trim().toLowerCase() || ''
    : '';
}
export function invitationCallback(hash: string, query: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const search = new URLSearchParams(query);
  const type = params.get('type');
  const error =
    params.has('error') || search.has('error') || params.has('error_code') || search.has('error_code');
  const token =
    type === 'invite' && params.get('refresh_token') && !error ? params.get('access_token') : null;
  return { token, broken: error || (type === 'invite' && !token) };
}
