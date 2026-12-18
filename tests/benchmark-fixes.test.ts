import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMessage } from '../src/lib/message-check.ts';
import { moroccanBrandInHost } from '../moroccan-brands.ts';

// The three fixes the 438-row benchmark asked for, each held to its own line so
// that fixing one does not quietly break another.

test('a one-time code that arrives is not a credential ask', () => {
  const report = checkMessage('كلمة مرور لمرة واحدة\nرمز:7682\nلـ :اصدار بطاقة صراف - جهاز الخدمة الذاتية', 'ar');
  assert.equal(report.verdict, 'clean');
  assert.ok(!report.signals.some((signal) => signal.code === 'MSG_CREDENTIAL_ASK'));
});

test('the same code asked for is still a credential ask', () => {
  const report = checkMessage('أدخل رمز التحقق الذي وصلك الآن لتأكيد العملية', 'ar');
  assert.ok(report.signals.some((signal) => signal.code === 'MSG_CREDENTIAL_ASK'));
});

test('a scam that wants a password confirmed is not let through by the OTP rule', () => {
  const report = checkMessage('عاجل: أكد كلمة المرور ديالك هنا وإلا غيتسد الحساب', 'ar');
  assert.ok(report.signals.some((signal) => signal.code === 'MSG_CREDENTIAL_ASK'));
});

test('a Gulf blocked-card SMS with a number to call is not clean', () => {
  const report = checkMessage(
    'عزيزالعميل تم حظر بطاقة الصراف الآلي الخاصة بك. لأنك لا تملك التحديث بعد.اتصل بهذا الرقم على الفور للتحديث 0573239824',
    'ar',
  );
  assert.notEqual(report.verdict, 'clean');
});

test('the same SMS typed with a Persian yeh and Arabic-Indic digits is read the same', () => {
  const report = checkMessage(
    'عزیزالعمیل تم حظر بطاقة الصراف الآلي الخاصة بك ٠٥٩٤٤٥٢٤١٣',
    'ar',
  );
  assert.notEqual(report.verdict, 'clean');
});

test('a Moroccan message that gives an official short code does not gain an impersonation finding', () => {
  const plain = checkMessage('سلام، غادي نوصل على السابعة.', 'ar');
  const withNumber = checkMessage('سلام، غادي نوصل على السابعة. اتصل على 4747.', 'ar');
  assert.equal(withNumber.riskScore, plain.riskScore);
  assert.ok(!withNumber.signals.some((signal) => signal.code === 'MSG_IMPERSONATION'));
});

test("a brand's own country domain is not an impersonation", () => {
  assert.equal(moroccanBrandInHost('wafacash.ma'), null);
  assert.equal(moroccanBrandInHost('attijariwafabank.ma'), null);
  assert.equal(moroccanBrandInHost('groupebcp.com'), null);
});

test('a lookalike the brand does not own is still an impersonation', () => {
  assert.equal(moroccanBrandInHost('wafacash-secure.com')?.id, 'wafacash');
  assert.equal(moroccanBrandInHost('wafacash.verify-login.com')?.id, 'wafacash');
  assert.equal(moroccanBrandInHost('attijariwafa-secure.net')?.id, 'attijariwafa');
});
