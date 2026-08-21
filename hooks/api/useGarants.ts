import { useMutation, useQuery } from '@tanstack/react-query';
import { garantsApi } from '@/lib/api/garantsApi';

export function useSendGarantInvite() {
  return useMutation({
    mutationFn: (params: { garantEmail: string; garantName: string }) =>
      garantsApi.invite(params),
  });
}

export function useGarantStatus(email: string | undefined) {
  return useQuery({
    queryKey: ['garant-status', email],
    queryFn:  () => garantsApi.getStatus(email!),
    enabled:  !!email,
    staleTime: 30_000,
  });
}
