// The sentence the product uses to describe itself, in one place.
//
// It appears twice: under the check page's title, and in the sign-in page's
// aside. A product that describes itself two ways reads as two products, so
// both read from here rather than each carrying its own copy of the words.

export const PRODUCT_LINE: Record<string, string> = {
  English:
    'Paste a link, a phone number or a bank account. Sussbury tells you what is known about it, why, and what to do next.',
  French:
    "Collez un lien, un numéro de téléphone ou un compte bancaire. Sussbury vous dit ce qu'on sait de cet élément, pourquoi, et quoi faire ensuite.",
  Spanish:
    'Pega un enlace, un número de teléfono o una cuenta bancaria. Sussbury te dice qué se sabe de eso, por qué, y qué hacer después.',
  German:
    'Füge einen Link, eine Telefonnummer oder ein Bankkonto ein. Sussbury sagt dir, was darüber bekannt ist, warum, und was du als Nächstes tun kannst.',
  Dutch:
    'Plak een link, een telefoonnummer of een bankrekening. Sussbury vertelt je wat erover bekend is, waarom, en wat je het beste kunt doen.',
};

export function productLine(language: string): string {
  return PRODUCT_LINE[language] ?? PRODUCT_LINE.English;
}
