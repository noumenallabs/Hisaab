import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useOfflineBlock } from "@/lib/network"
import { fetchTrips, fetchTrip, createTrip, joinByCode } from "./api"

export const tripKeys = {
  all: ["trips"] as const,
  list: () => [...tripKeys.all, "list"] as const,
  detail: (id: string) => [...tripKeys.all, "detail", id] as const,
}

export function useTripsQuery() {
  return useQuery({
    queryKey: tripKeys.list(),
    queryFn: fetchTrips,
    enabled: true,
  })
}

export function useTrip(id: string) {
  return useQuery({
    queryKey: tripKeys.detail(id),
    queryFn: () => fetchTrip(id),
    enabled: true,
    retry: false,
  })
}

export function useCreateTrip() {
  const qc = useQueryClient()
  const { blockIfOffline } = useOfflineBlock()
  return useMutation({
    mutationFn: (input: Parameters<typeof createTrip>[0]) => {
      blockIfOffline()
      return createTrip(input)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: tripKeys.all }),
  })
}
export function useJoinTrip() {
  const qc = useQueryClient()
  const { blockIfOffline } = useOfflineBlock()
  return useMutation({
    mutationFn: (code: string) => {
      blockIfOffline()
      return joinByCode(code)
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: tripKeys.all }),
  })
}
