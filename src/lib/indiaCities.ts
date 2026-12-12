export interface IndiaCity {
  name: string;
  state: string;
  lat: number;
  lng: number;
  featured?: boolean;
}

export const INDIA_CITIES: IndiaCity[] = [
  // Featured quick-tap cities first
  { name: 'Patna', state: 'Bihar', lat: 25.6093, lng: 85.1376, featured: true },
  { name: 'Delhi', state: 'Delhi NCR', lat: 28.6139, lng: 77.209, featured: true },
  { name: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462, featured: true },
  { name: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639, featured: true },
  { name: 'Mumbai', state: 'Maharashtra', lat: 19.076, lng: 72.8777, featured: true },
  { name: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lng: 77.5946, featured: true },

  // Major metros & Tier-1/2/3 cities across all 28 states & 8 UTs
  { name: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867 },
  { name: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { name: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567 },
  { name: 'Ahmedabad', state: 'Gujarat', lat: 23.0225, lng: 72.5714 },
  { name: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873 },
  { name: 'Surat', state: 'Gujarat', lat: 21.1702, lng: 72.8311 },
  { name: 'Kanpur', state: 'Uttar Pradesh', lat: 26.4499, lng: 80.3319 },
  { name: 'Nagpur', state: 'Maharashtra', lat: 21.1458, lng: 79.0882 },
  { name: 'Indore', state: 'Madhya Pradesh', lat: 22.7196, lng: 75.8577 },
  { name: 'Bhopal', state: 'Madhya Pradesh', lat: 23.2599, lng: 77.4126 },
  { name: 'Visakhapatnam', state: 'Andhra Pradesh', lat: 17.6868, lng: 83.2185 },
  { name: 'Thane', state: 'Maharashtra', lat: 19.2183, lng: 72.9781 },
  { name: 'Navi Mumbai', state: 'Maharashtra', lat: 19.033, lng: 73.0297 },
  { name: 'Noida', state: 'Uttar Pradesh', lat: 28.5355, lng: 77.391 },
  { name: 'Gurugram', state: 'Haryana', lat: 28.4595, lng: 77.0266 },
  { name: 'Faridabad', state: 'Haryana', lat: 28.4089, lng: 77.3178 },
  { name: 'Ghaziabad', state: 'Uttar Pradesh', lat: 28.6692, lng: 77.4538 },

  // Bihar
  { name: 'Gaya', state: 'Bihar', lat: 24.7914, lng: 85.0002 },
  { name: 'Muzaffarpur', state: 'Bihar', lat: 26.1209, lng: 85.3647 },
  { name: 'Bhagalpur', state: 'Bihar', lat: 25.2425, lng: 86.9842 },
  { name: 'Darbhanga', state: 'Bihar', lat: 26.1542, lng: 85.8918 },
  { name: 'Purnia', state: 'Bihar', lat: 25.7771, lng: 87.4753 },
  { name: 'Begusarai', state: 'Bihar', lat: 25.4182, lng: 86.1272 },
  { name: 'Ara', state: 'Bihar', lat: 25.556, lng: 84.6634 },
  { name: 'Chapra', state: 'Bihar', lat: 25.7811, lng: 84.7543 },
  { name: 'Bihar Sharif', state: 'Bihar', lat: 25.1982, lng: 85.5149 },
  { name: 'Katihar', state: 'Bihar', lat: 25.5459, lng: 87.5719 },
  { name: 'Munger', state: 'Bihar', lat: 25.3708, lng: 86.4734 },
  { name: 'Saharsa', state: 'Bihar', lat: 25.877, lng: 86.5944 },
  { name: 'Sasaram', state: 'Bihar', lat: 24.949, lng: 84.0314 },
  { name: 'Siwan', state: 'Bihar', lat: 26.2196, lng: 84.3567 },
  { name: 'Bettiah', state: 'Bihar', lat: 26.8025, lng: 84.5042 },
  { name: 'Motihari', state: 'Bihar', lat: 26.647, lng: 84.9166 },
  { name: 'Hajipur', state: 'Bihar', lat: 25.6858, lng: 85.2146 },

  // Uttar Pradesh
  { name: 'Varanasi', state: 'Uttar Pradesh', lat: 25.3176, lng: 82.9739 },
  { name: 'Prayagraj', state: 'Uttar Pradesh', lat: 25.4358, lng: 81.8463 },
  { name: 'Agra', state: 'Uttar Pradesh', lat: 27.1767, lng: 78.0081 },
  { name: 'Meerut', state: 'Uttar Pradesh', lat: 28.9845, lng: 77.7064 },
  { name: 'Gorakhpur', state: 'Uttar Pradesh', lat: 26.7606, lng: 83.3732 },
  { name: 'Bareilly', state: 'Uttar Pradesh', lat: 28.367, lng: 79.4304 },
  { name: 'Aligarh', state: 'Uttar Pradesh', lat: 27.8974, lng: 78.088 },
  { name: 'Moradabad', state: 'Uttar Pradesh', lat: 28.8386, lng: 78.7733 },
  { name: 'Saharanpur', state: 'Uttar Pradesh', lat: 29.968, lng: 77.5552 },
  { name: 'Jhansi', state: 'Uttar Pradesh', lat: 25.4484, lng: 78.5685 },
  { name: 'Mathura', state: 'Uttar Pradesh', lat: 27.4924, lng: 77.6737 },
  { name: 'Ayodhya', state: 'Uttar Pradesh', lat: 26.7922, lng: 82.1998 },
  { name: 'Firozabad', state: 'Uttar Pradesh', lat: 27.1591, lng: 78.3957 },

  // Jharkhand & West Bengal & Odisha
  { name: 'Ranchi', state: 'Jharkhand', lat: 23.3441, lng: 85.3096 },
  { name: 'Jamshedpur', state: 'Jharkhand', lat: 22.8046, lng: 86.2029 },
  { name: 'Dhanbad', state: 'Jharkhand', lat: 23.7957, lng: 86.4304 },
  { name: 'Bokaro', state: 'Jharkhand', lat: 23.6693, lng: 86.1511 },
  { name: 'Deoghar', state: 'Jharkhand', lat: 24.4852, lng: 86.6948 },
  { name: 'Hazaribagh', state: 'Jharkhand', lat: 23.9925, lng: 85.3637 },
  { name: 'Howrah', state: 'West Bengal', lat: 22.5958, lng: 88.2636 },
  { name: 'Siliguri', state: 'West Bengal', lat: 26.7271, lng: 88.3953 },
  { name: 'Durgapur', state: 'West Bengal', lat: 23.5204, lng: 87.3119 },
  { name: 'Asansol', state: 'West Bengal', lat: 23.6739, lng: 86.9524 },
  { name: 'Kharagpur', state: 'West Bengal', lat: 22.346, lng: 87.232 },
  { name: 'Bhubaneswar', state: 'Odisha', lat: 20.2961, lng: 85.8245 },
  { name: 'Cuttack', state: 'Odisha', lat: 20.4625, lng: 85.883 },
  { name: 'Rourkela', state: 'Odisha', lat: 22.2604, lng: 84.8536 },
  { name: 'Puri', state: 'Odisha', lat: 19.8135, lng: 85.8312 },
  { name: 'Sambalpur', state: 'Odisha', lat: 21.4669, lng: 83.9812 },

  // Maharashtra & Gujarat & Goa
  { name: 'Nashik', state: 'Maharashtra', lat: 19.9975, lng: 73.7898 },
  { name: 'Chhatrapati Sambhajinagar', state: 'Maharashtra', lat: 19.8762, lng: 75.3433 },
  { name: 'Solapur', state: 'Maharashtra', lat: 17.6599, lng: 75.9064 },
  { name: 'Kolhapur', state: 'Maharashtra', lat: 16.705, lng: 74.2433 },
  { name: 'Amravati', state: 'Maharashtra', lat: 20.9374, lng: 77.7796 },
  { name: 'Nanded', state: 'Maharashtra', lat: 19.1383, lng: 77.321 },
  { name: 'Akola', state: 'Maharashtra', lat: 20.7002, lng: 77.0082 },
  { name: 'Vadodara', state: 'Gujarat', lat: 22.3072, lng: 73.1812 },
  { name: 'Rajkot', state: 'Gujarat', lat: 22.3039, lng: 70.8022 },
  { name: 'Bhavnagar', state: 'Gujarat', lat: 21.7645, lng: 72.1519 },
  { name: 'Jamnagar', state: 'Gujarat', lat: 22.4707, lng: 70.0577 },
  { name: 'Gandhinagar', state: 'Gujarat', lat: 23.2156, lng: 72.6369 },
  { name: 'Panaji', state: 'Goa', lat: 15.4909, lng: 73.8278 },
  { name: 'Margao', state: 'Goa', lat: 15.2832, lng: 73.9862 },

  // Rajasthan, MP & Chhattisgarh
  { name: 'Jodhpur', state: 'Rajasthan', lat: 26.2389, lng: 73.0243 },
  { name: 'Udaipur', state: 'Rajasthan', lat: 24.5854, lng: 73.7125 },
  { name: 'Kota', state: 'Rajasthan', lat: 25.2138, lng: 75.8648 },
  { name: 'Ajmer', state: 'Rajasthan', lat: 26.4499, lng: 74.6399 },
  { name: 'Bikaner', state: 'Rajasthan', lat: 28.0229, lng: 73.3119 },
  { name: 'Jabalpur', state: 'Madhya Pradesh', lat: 23.1815, lng: 79.9864 },
  { name: 'Gwalior', state: 'Madhya Pradesh', lat: 26.2183, lng: 78.1828 },
  { name: 'Ujjain', state: 'Madhya Pradesh', lat: 23.1765, lng: 75.7885 },
  { name: 'Sagar', state: 'Madhya Pradesh', lat: 23.8388, lng: 78.7378 },
  { name: 'Raipur', state: 'Chhattisgarh', lat: 21.2514, lng: 81.6296 },
  { name: 'Bhilai', state: 'Chhattisgarh', lat: 21.1938, lng: 81.3509 },
  { name: 'Bilaspur', state: 'Chhattisgarh', lat: 22.0797, lng: 82.1409 },
  { name: 'Korba', state: 'Chhattisgarh', lat: 22.3595, lng: 82.7501 },

  // Punjab, Haryana, Chandigarh, Himachal, Uttarakhand, J&K, Ladakh
  { name: 'Chandigarh', state: 'Chandigarh', lat: 30.7333, lng: 76.7794 },
  { name: 'Ludhiana', state: 'Punjab', lat: 30.901, lng: 75.8573 },
  { name: 'Amritsar', state: 'Punjab', lat: 31.634, lng: 74.8723 },
  { name: 'Jalandhar', state: 'Punjab', lat: 31.326, lng: 75.5762 },
  { name: 'Patiala', state: 'Punjab', lat: 30.3398, lng: 76.3869 },
  { name: 'Bathinda', state: 'Punjab', lat: 30.211, lng: 74.9455 },
  { name: 'Ambala', state: 'Haryana', lat: 30.3782, lng: 76.7767 },
  { name: 'Panipat', state: 'Haryana', lat: 29.3909, lng: 76.9635 },
  { name: 'Rohtak', state: 'Haryana', lat: 28.8955, lng: 76.6066 },
  { name: 'Hisar', state: 'Haryana', lat: 29.1492, lng: 75.7217 },
  { name: 'Dehradun', state: 'Uttarakhand', lat: 30.3165, lng: 78.0322 },
  { name: 'Haridwar', state: 'Uttarakhand', lat: 29.9457, lng: 78.1642 },
  { name: 'Haldwani', state: 'Uttarakhand', lat: 29.2183, lng: 79.513 },
  { name: 'Roorkee', state: 'Uttarakhand', lat: 29.8543, lng: 77.888 },
  { name: 'Shimla', state: 'Himachal Pradesh', lat: 31.1048, lng: 77.1734 },
  { name: 'Dharamshala', state: 'Himachal Pradesh', lat: 32.219, lng: 76.3234 },
  { name: 'Srinagar', state: 'Jammu & Kashmir', lat: 34.0837, lng: 74.7973 },
  { name: 'Jammu', state: 'Jammu & Kashmir', lat: 32.7266, lng: 74.857 },
  { name: 'Leh', state: 'Ladakh', lat: 34.1526, lng: 77.5771 },

  // South India (Karnataka, Kerala, Tamil Nadu, Andhra Pradesh, Telangana, Puducherry)
  { name: 'Mysuru', state: 'Karnataka', lat: 12.2958, lng: 76.6394 },
  { name: 'Mangaluru', state: 'Karnataka', lat: 12.9141, lng: 74.856 },
  { name: 'Hubli-Dharwad', state: 'Karnataka', lat: 15.3647, lng: 75.124 },
  { name: 'Belagavi', state: 'Karnataka', lat: 15.8497, lng: 74.4977 },
  { name: 'Kalaburagi', state: 'Karnataka', lat: 17.3297, lng: 76.8343 },
  { name: 'Kochi', state: 'Kerala', lat: 9.9312, lng: 76.2673 },
  { name: 'Thiruvananthapuram', state: 'Kerala', lat: 8.5241, lng: 76.9366 },
  { name: 'Kozhikode', state: 'Kerala', lat: 11.2588, lng: 75.7804 },
  { name: 'Thrissur', state: 'Kerala', lat: 10.5276, lng: 76.2144 },
  { name: 'Kollam', state: 'Kerala', lat: 8.8932, lng: 76.6141 },
  { name: 'Kannur', state: 'Kerala', lat: 11.8745, lng: 75.3704 },
  { name: 'Coimbatore', state: 'Tamil Nadu', lat: 11.0168, lng: 76.9558 },
  { name: 'Madurai', state: 'Tamil Nadu', lat: 9.9252, lng: 78.1198 },
  { name: 'Tiruchirappalli', state: 'Tamil Nadu', lat: 10.7905, lng: 78.7047 },
  { name: 'Salem', state: 'Tamil Nadu', lat: 11.6643, lng: 78.146 },
  { name: 'Tiruppur', state: 'Tamil Nadu', lat: 11.1085, lng: 77.3411 },
  { name: 'Vellore', state: 'Tamil Nadu', lat: 12.9165, lng: 79.1325 },
  { name: 'Erode', state: 'Tamil Nadu', lat: 11.341, lng: 77.7172 },
  { name: 'Tirunelveli', state: 'Tamil Nadu', lat: 8.7139, lng: 77.7567 },
  { name: 'Vijayawada', state: 'Andhra Pradesh', lat: 16.5062, lng: 80.648 },
  { name: 'Guntur', state: 'Andhra Pradesh', lat: 16.3067, lng: 80.4365 },
  { name: 'Tirupati', state: 'Andhra Pradesh', lat: 13.6288, lng: 79.4192 },
  { name: 'Nellore', state: 'Andhra Pradesh', lat: 14.4426, lng: 79.9865 },
  { name: 'Kakinada', state: 'Andhra Pradesh', lat: 16.9891, lng: 82.2475 },
  { name: 'Rajahmundry', state: 'Andhra Pradesh', lat: 17.0005, lng: 81.804 },
  { name: 'Warangal', state: 'Telangana', lat: 17.9689, lng: 79.5941 },
  { name: 'Nizamabad', state: 'Telangana', lat: 18.6725, lng: 78.0941 },
  { name: 'Puducherry', state: 'Puducherry', lat: 11.9416, lng: 79.8083 },

  // North-East & Island UTs
  { name: 'Guwahati', state: 'Assam', lat: 26.1445, lng: 91.7362 },
  { name: 'Silchar', state: 'Assam', lat: 24.8333, lng: 92.7789 },
  { name: 'Dibrugarh', state: 'Assam', lat: 27.4728, lng: 94.912 },
  { name: 'Shillong', state: 'Meghalaya', lat: 25.5788, lng: 91.8933 },
  { name: 'Imphal', state: 'Manipur', lat: 24.817, lng: 93.9368 },
  { name: 'Agartala', state: 'Tripura', lat: 23.8315, lng: 91.2868 },
  { name: 'Aizawl', state: 'Mizoram', lat: 23.7271, lng: 92.7176 },
  { name: 'Kohima', state: 'Nagaland', lat: 25.6751, lng: 94.1086 },
  { name: 'Dimapur', state: 'Nagaland', lat: 25.9091, lng: 93.7266 },
  { name: 'Itanagar', state: 'Arunachal Pradesh', lat: 27.0844, lng: 93.6053 },
  { name: 'Gangtok', state: 'Sikkim', lat: 27.3389, lng: 88.6065 },
  { name: 'Port Blair', state: 'Andaman & Nicobar', lat: 11.6234, lng: 92.7265 },
  { name: 'Silvassa', state: 'Dadra & Nagar Haveli', lat: 20.2737, lng: 73.0191 },
  { name: 'Daman', state: 'Daman & Diu', lat: 20.3974, lng: 72.8328 },
  { name: 'Kavaratti', state: 'Lakshadweep', lat: 10.5669, lng: 72.642 },
];

export const FEATURED_INDIA_CITIES: IndiaCity[] = INDIA_CITIES.filter((c) => c.featured);

export function filterIndiaCities(query: string, limit = 18): IndiaCity[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    return FEATURED_INDIA_CITIES;
  }

  const startsWith: IndiaCity[] = [];
  const includesName: IndiaCity[] = [];
  const includesState: IndiaCity[] = [];

  for (const city of INDIA_CITIES) {
    const nameLower = city.name.toLowerCase();
    const stateLower = city.state.toLowerCase();
    if (nameLower.startsWith(q)) {
      startsWith.push(city);
    } else if (nameLower.includes(q)) {
      includesName.push(city);
    } else if (stateLower.includes(q)) {
      includesState.push(city);
    }
  }

  return [...startsWith, ...includesName, ...includesState].slice(0, limit);
}

export interface PhotonCityFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    countrycode?: string;
    type?: string;
    osm_key?: string;
  };
}

const ALLOWED_PHOTON_TYPES = new Set([
  'city',
  'town',
  'village',
  'district',
  'county',
  'locality',
  'suburb',
  'borough',
  'municipality',
  'state',
  'hamlet',
]);

export function parsePhotonIndiaCities(features: PhotonCityFeature[]): IndiaCity[] {
  const seen = new Set<string>();
  const results: IndiaCity[] = [];

  for (const feat of features) {
    const props = feat.properties;
    const coords = feat.geometry?.coordinates;
    if (!props || !coords || coords.length < 2) continue;

    const cc = (props.countrycode ?? '').toUpperCase();
    const country = (props.country ?? '').toLowerCase();
    if (cc && cc !== 'IN' && !country.includes('india')) continue;

    const placeType = (props.type ?? '').toLowerCase();
    if (placeType && !ALLOWED_PHOTON_TYPES.has(placeType)) continue;
    if (props.osm_key && props.osm_key !== 'place' && props.osm_key !== 'boundary') continue;

    const name = (props.name || props.city || '').trim();
    const state = (props.state || 'India').trim();
    const [lng, lat] = coords;
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    // India bounding box sanity check (lat 6..38, lng 68..98)
    if (lat < 6 || lat > 38 || lng < 68 || lng > 98) continue;

    const key = `${name.toLowerCase()}|${state.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    results.push({
      name,
      state,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    });
    if (results.length >= 10) break;
  }

  return results;
}
