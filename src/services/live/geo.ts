/**
 * Live: address auto-fill through the server's Google Maps (GET /geo/pincode/:pin), only when
 * GET /config/public says `addressAutofill`. Errors (503 not set up, 404, 429) carry a message.
 */
import { api } from './http';
import { loadPublicConfig } from './session';

export interface FoundAddress {
  line: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  formatted: string;
  areas?: string[];
}

export const addressAutofillOn = () => loadPublicConfig().then((c) => c?.addressAutofill === true);
export const addressOfPincode = (pincode: string) => api.get<FoundAddress>(`geo/pincode/${pincode}`);
