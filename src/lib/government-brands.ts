// Government bodies that get impersonated, with the domains that are actually
// theirs. Where the browser can read it too: the taxonomy files a copied brand by
// whether it is a government body or a business.

export const GOVERNMENT_BRANDS: Record<string, string[]> = {
  irs: ["irs.gov"],
  ssa: ["ssa.gov"],
  medicare: ["medicare.gov"],
  dmv: ["dmv.ca.gov", "dmv.ny.gov", "dmv.state.nv.us"],
  fbi: ["fbi.gov"],
  usps: ["usps.com"],
  treasury: ["treasury.gov"],
  hmrc: ["gov.uk"],
  govuk: ["gov.uk"],
  servicepublic: ["service-public.fr"],
  ameli: ["ameli.fr"],
  seguridadesocial: ["seg-social.es"],
  agenciatributaria: ["agenciatributaria.es"],
  cnss: ["cnss.ma"],
  douane: ["douane.gov.ma"],
};

/** True when an impersonated brand name is a government body, not a business. */
export function isGovernmentBrand(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(GOVERNMENT_BRANDS, name.toLowerCase());
}
