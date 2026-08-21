import { apiClient } from "./client";

export interface PlacePrediction {
  placeId: string;
  label: string;
}

export interface PlaceDetails {
  latitude: number;
  longitude: number;
  label: string;
}

export const placesApi = {
  async autocomplete(
    input: string,
    near?: { latitude: number; longitude: number }
  ): Promise<PlacePrediction[]> {
    const { data } = await apiClient.get<{ predictions: PlacePrediction[] }>(
      "/api/places/autocomplete",
      {
        params: {
          input,
          ...(near ? { lat: near.latitude, lng: near.longitude } : {}),
        },
      }
    );
    return data.predictions;
  },

  async details(placeId: string): Promise<PlaceDetails> {
    const { data } = await apiClient.get<PlaceDetails>("/api/places/details", {
      params: { placeId },
    });
    return data;
  },
};