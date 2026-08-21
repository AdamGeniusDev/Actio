import { apiClient } from '@/lib/api/client';

export type GarantConsentStatus = 'pending' | 'accepted' | 'declined' | 'not_invited';

export const garantsApi = {
  async invite(params: { garantEmail: string; garantName: string }): Promise<void> {
    await apiClient.post('/api/garants/invite', params);
  },

  async getStatus(email: string): Promise<GarantConsentStatus> {
    const { data } = await apiClient.get<{ status: GarantConsentStatus }>(
      `/api/garants/status?email=${encodeURIComponent(email)}`,
    );
    return data.status;
  },
};
