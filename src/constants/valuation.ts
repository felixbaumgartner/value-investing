export const PROJECTION_YEARS = 5;

export const HORIZON_OPTIONS = [3, 5, 7, 10] as const;

export const DISCOUNT_RATES = [0.05, 0.08, 0.1, 0.12, 0.15] as const;

export const HURDLE_RATE_OPTIONS = [0.08, 0.1, 0.12, 0.15] as const;

export const MARGIN_OF_SAFETY_OPTIONS = [0, 0.15, 0.25, 0.35] as const;

export const EPS_CAGR_INPUT = {
  min: -10,
  max: 40,
  step: 0.5,
} as const;

export const PE_INPUT = {
  min: 5,
  max: 60,
  step: 0.5,
  defaultValue: 15,
} as const;

export const BVPS_CAGR_INPUT = {
  min: -10,
  max: 40,
  step: 0.5,
} as const;

export const ROE_INPUT = {
  min: 0,
  max: 60,
  step: 0.5,
} as const;

export const FCF_CAGR_INPUT = {
  min: -10,
  max: 40,
  step: 0.5,
} as const;

export const PFCF_INPUT = {
  min: 5,
  max: 60,
  step: 0.5,
  defaultValue: 18,
} as const;

export const SBC_HAIRCUT_INPUT = {
  min: 0,
  max: 50,
  step: 1,
  defaultValue: 0,
} as const;

export const EPV_DISCOUNT_INPUT = {
  min: 6,
  max: 16,
  step: 0.5,
  defaultValue: 9,
} as const;
