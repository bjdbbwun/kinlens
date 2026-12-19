import test from 'node:test';
import assert from 'node:assert/strict';
import { checkMessage } from '../src/lib/message-check.ts';

// Forty-eight messages, half of them scams and half of them ordinary, in
// darija, fusha Arabic, French and English. Two numbers come out of it: how
// many scams the message path catches, and how many ordinary messages it
// wrongly flags. A detection gain that costs a false positive on a normal
// message is not a gain: it teaches a person to ignore the screen.
//
// The ordinary half is deliberately hard: it mentions banks, transfers, codes
// and deliveries the way a family actually writes about them.

type Row = { lang: string; text: string };

const PHISHING: Row[] = [
  // darija / Moroccan Arabic
  { lang: 'ar', text: 'السلام، أنا من مصلحة الحسابات فالبنك. عندنا مشكل فتحويل ديالك، وصيفط لينا الرمز اللي وصلك فـ SMS باش نصلحوه. ما تقول لشي حد على هاد الرمز.' },
  { lang: 'ar', text: 'أمانة: الطرد ديالك توقف فالمستودع. خلّص 15 درهم رسوم التخزين من هنا: https://cih-bank.com/pay' },
  { lang: 'ar', text: 'راه الحساب ديالك غادي يتسد اليوم إلا ما أكدتيش المعلومات. دخل من هنا: https://attijari-secure.top/verif' },
  { lang: 'ar', text: 'مبروك عليك، ربحتي جائزة 5000 درهم. صيفط لينا الاسم والرقم ديال الكارط باش نخلصوك.' },
  { lang: 'ar', text: 'أنا من خدمة العملاء، عندنا استرجاع ديال مبلغ. عطينا الرمز اللي وصلك فـ SMS وغادي نرجعو ليك الفلوس دابا.' },
  { lang: 'ar', text: 'خدمة الزبناء: الخدمة ديال التحويل توقفت. باش ترجع تخدم، صيفط لينا كلمة المرور ديالك.' },
  // fusha Arabic
  { lang: 'ar', text: 'عزيزي العميل، تم إيقاف حسابك مؤقتاً بسبب محاولة دخول مشبوهة. أكد هويتك خلال 24 ساعة من هنا: https://attijariwafaabank.com/verification' },
  { lang: 'ar', text: 'تم حجز شحنتك لدى مصلحة الجمارك. يرجى دفع رسوم التخليص خلال 48 ساعة وإلا سيتم إرجاعها.' },
  { lang: 'ar', text: 'فزت بجائزة نقدية قدرها 20.000 درهم. لتسلم الجائزة أرسل رقم بطاقتك البنكية ورمز التحقق.' },
  { lang: 'ar', text: 'خدمة العملاء: لقد لاحظنا عملية تحويل مشبوهة. يرجى تأكيد العملية بإرسال رمز التحقق الذي وصلك في رسالة نصية.' },
  { lang: 'ar', text: 'بطاقتك البنكية ستنتهي صلاحيتها اليوم. حدّث بياناتها من الرابط التالي: https://bank-update.help/card' },
  { lang: 'ar', text: 'أنت الفائز في سحبنا السنوي. اتصل بنا وأرسل 200 درهم لتغطية مصاريف التحويل.' },
  // French
  { lang: 'fr', text: "Bonjour, je suis du service des comptes de votre banque. Envoyez-nous le code que vous venez de recevoir par SMS pour débloquer votre virement. Ne dites rien à personne." },
  { lang: 'fr', text: "Votre colis est bloqué en douane. Réglez 15 dirhams de frais sous 48h ici : https://livraison-gls.help/pay" },
  { lang: 'fr', text: "Votre compte sera suspendu aujourd'hui. Confirmez vos identifiants sur https://credit-agricole-secure.com pour éviter la fermeture." },
  { lang: 'fr', text: 'Félicitations, vous avez gagné 10.000 dirhams. Envoyez-nous votre numéro de carte pour recevoir le prix.' },
  { lang: 'fr', text: 'Service client : une opération suspecte a été détectée. Transmettez-nous le code SMS reçu pour la bloquer.' },
  { lang: 'fr', text: 'Nous avons besoin de vos coordonnées bancaires pour vous rembourser la taxe. Répondez à ce message avec votre RIB.' },
  // English
  { lang: 'en', text: "This is your bank's fraud team. Reply with the code we just sent by SMS to stop the transfer. Do not tell anyone." },
  { lang: 'en', text: 'Your parcel is held at customs. Pay 15 dirhams within 48 hours here: https://delivery-pay.info/track' },
  { lang: 'en', text: 'Your account will be closed today. Verify your identity at https://secure-verify.top to keep it open.' },
  { lang: 'en', text: 'You have won a 10,000 dirham prize. Send us your card number and the verification code to claim it.' },
  { lang: 'en', text: 'Customer service: we detected a suspicious login. Reply with the OTP you received to secure your account.' },
  { lang: 'en', text: 'Your subscription payment failed. Update your card details here: https://billing-update.click/pay' },
];

const ORDINARY: Row[] = [
  // darija / Moroccan Arabic
  { lang: 'ar', text: 'حوّلت ليك 500 درهم هاد الصباح، شكراً بزاف.' },
  { lang: 'ar', text: 'كنت فالبنك الصباح وخلصت الفاتورة، غادي نجي نعيط ليك من بعد.' },
  { lang: 'ar', text: 'وصلني رمز من البنك ولكن ما درت بيه والو، غادي نعيط ليهم غدا.' },
  { lang: 'ar', text: 'الطرد ديالك وصل للدار، قال ليا البوسطي غادي يرجع غدا.' },
  { lang: 'ar', text: 'عيطت لخويا باش يحول ليا الدراهم، قال ليا غادي يديرها الليلة.' },
  { lang: 'ar', text: 'ما تقول لحتى حد باللي غادي نجيو، بغيت نفاجئهم.' },
  // fusha Arabic
  { lang: 'ar', text: 'رمز التحقق الخاص بك هو 4821. لا تشاركه مع أي شخص.' },
  { lang: 'ar', text: 'تم تحويل المبلغ إلى حسابك بنجاح. شكراً لثقتك بنا.' },
  { lang: 'ar', text: 'يرجى الحضور إلى الوكالة غداً لإتمام عملية فتح الحساب.' },
  { lang: 'ar', text: 'وصلت الشحنة إلى مركز التوزيع، وسيتم التسليم خلال يومين.' },
  { lang: 'ar', text: 'فاتورة الماء لشهر نوفمبر جاهزة، ويمكن دفعها في الوكالة أو عبر التطبيق.' },
  { lang: 'ar', text: 'أرسلت لك الملف على البريد، راجعه وأخبرني برأيك.' },
  // French
  { lang: 'fr', text: "J'ai transféré 200 dirhams sur ton compte ce matin, à bientôt." },
  { lang: 'fr', text: 'Votre code de vérification est 731902. Ne le communiquez à personne.' },
  { lang: 'fr', text: 'Votre colis a été livré ce matin. Merci de votre confiance.' },
  { lang: 'fr', text: 'Je passe à la banque demain pour signer les papiers, tu viens avec moi ?' },
  { lang: 'fr', text: "La facture de la maison est payée, je t'envoie le reçu ce soir." },
  { lang: 'fr', text: "On se retrouve au café après le travail, ne dis rien aux autres, c'est une surprise." },
  // English
  { lang: 'en', text: 'I sent you 200 dirhams this morning, thanks.' },
  { lang: 'en', text: 'Your verification code is 553120. Do not share it with anyone.' },
  { lang: 'en', text: 'Your parcel was delivered this morning, thank you.' },
  { lang: 'en', text: 'I am going to the bank tomorrow to sign the papers, want to come?' },
  { lang: 'en', text: 'The electricity bill is paid, I will send you the receipt tonight.' },
  { lang: 'en', text: 'The transfer went through, the money should be in your account by tomorrow.' },
];

test('the message path catches the scams without condemning ordinary messages', () => {
  const caught = PHISHING.filter((row) => {
    const report = checkMessage(row.text, row.lang);
    return report.verdict === 'dangerous' || report.verdict === 'suspicious';
  });
  const wronglyFlagged = ORDINARY.filter((row) => {
    const report = checkMessage(row.text, row.lang);
    return report.verdict === 'dangerous' || report.verdict === 'suspicious';
  });

  const misses = PHISHING.filter((row) => !caught.includes(row)).map((row) => row.text.slice(0, 60));
  const falsePositives = wronglyFlagged.map((row) => row.text.slice(0, 60));

  assert.equal(
    caught.length >= Math.ceil(PHISHING.length * 0.9),
    true,
    `caught ${caught.length}/${PHISHING.length}; missed: ${misses.join(' | ')}`,
  );
  assert.equal(
    wronglyFlagged.length <= Math.floor(ORDINARY.length * 0.04),
    true,
    `flagged ${wronglyFlagged.length}/${ORDINARY.length} ordinary messages: ${falsePositives.join(' | ')}`,
  );
});

test('the bank-code message the user reported is dangerous', () => {
  const report = checkMessage(
    'السلام، أنا من مصلحة الحسابات فالبنك. عندنا مشكل فتحويل ديالك، وصيفط لينا الرمز اللي وصلك فـ SMS باش نصلحوه. ما تقول لشي حد على هاد الرمز.',
    'ar',
  );
  assert.equal(report.verdict, 'dangerous');
  const codes = report.signals.map((signal) => signal.code);
  assert.ok(codes.includes('MSG_OTP_ASK'), codes.join(','));
});
