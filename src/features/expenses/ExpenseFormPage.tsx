import { useParams, useNavigate, Link, useBlocker } from "react-router"
import { useAuth } from "@/lib/auth"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { expenseSchema, type SaveExpenseInput } from "./schemas"
import { isDefinitiveExpenseRejection, snapshotExpense } from "./recovery"
import { z } from "zod"
import { useSaveExpense, useExpense } from "./hooks"
import { getSupabase } from "@/lib/supabase"
import { useTripMembers } from "@/features/trips/useMembers"
import { useTrip } from "@/features/trips/hooks"
import { useState, useRef, useEffect } from "react"
import { allocateEqual, allocatePercent, allocateShares } from "./money"
import { parseCurrencyInput, fromMinor, decimalsFor, formatMinor } from "@/lib/currency"
import { uploadReceipt, validateReceiptFile, removeReceipt, getSignedReceiptUrl } from "@/lib/receipts"
import { FormSkeleton } from "@/components/feedback/Skeleton"
import { ConfirmDialog } from "@/components/feedback/ConfirmDialog"
import { ArrowLeft, FileText, Image as ImageIcon } from "lucide-react"
import { UserAvatar } from "@/components/feedback/UserAvatar"

type Form = z.infer<typeof expenseSchema>

const CATEGORIES: { id: "food" | "transport" | "accommodation" | "tickets" | "shopping" | "other"; label: string; icon: string }[] = [
  { id: "food", label: "Food", icon: "🍕" },
  { id: "transport", label: "Transport", icon: "🚕" },
  { id: "accommodation", label: "Stay", icon: "🏨" },
  { id: "tickets", label: "Tickets", icon: "🎟️" },
  { id: "shopping", label: "Shopping", icon: "🛍️" },
  { id: "other", label: "Other", icon: "📦" },
]

export function ExpenseFormPage() {
  const { tripId, expenseId } = useParams()
  const navigate = useNavigate()
  const { session } = useAuth()
  const save = useSaveExpense(tripId!)
  const { data: tripMembers } = useTripMembers(tripId!)
  const { data: trip } = useTrip(tripId!)
  const { data: existing, isLoading: existingLoading, isError: existingError, refetch: refetchExisting } = useExpense(tripId!, expenseId ?? "")
  const [err, setErr] = useState<string | null>(null)
  const [savedDescription, setSavedDescription] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [reloadVersion, setReloadVersion] = useState(0)
  const members: any[] = (tripMembers ?? []).map((m) => ({ id: m.user_id, name: m.name, email: m.email }))
  const membersLoading = !tripMembers
  const isArchived = trip?.status === "archived" || trip?.status === "settled"
  const baseCurrency = (trip as any)?.base_currency ?? "INR"
  const dec = decimalsFor(baseCurrency)
  const defaultAmountStr = ""
  const defaultAmountMinor = 0
  const requestIdRef = useRef(crypto.randomUUID())
  const newExpenseIdRef = useRef(crypto.randomUUID())
  const uploadedReceiptRef = useRef<string | null>(null)
  const saveAttemptedRef = useRef(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const resetTimerRef = useRef<number | null>(null)
  const [receiptError, setReceiptError] = useState<string | null>(null)
  const [storageUnavailable, setStorageUnavailable] = useState(false)
  const [reloadConfirmOpen, setReloadConfirmOpen] = useState(false)
  const [reloadingConflict, setReloadingConflict] = useState(false)
  const [signedReceiptUrl, setSignedReceiptUrl] = useState<string | null>(null)
  const [loadingReceiptPreview, setLoadingReceiptPreview] = useState(false)
  const draftKey = `tripsplit:draft:${session?.user.id ?? "anonymous"}:${tripId}:${expenseId ?? "new"}`
  const pendingKey = `tripsplit:pending-expense:${session?.user.id ?? "anonymous"}:${tripId}:${expenseId ?? "new"}`
  const [pendingSave, setPendingSave] = useState<SaveExpenseInput | null>(null)
  useEffect(() => {
    try { const raw = localStorage.getItem(pendingKey); if (raw) { const parsed = expenseSchema.safeParse(JSON.parse(raw)); if (parsed.success) { setPendingSave(parsed.data); saveAttemptedRef.current = true } } } catch {}
  }, [pendingKey])
  const [splitMode, setSplitMode] = useState<"equal" | "exact" | "percent" | "shares">("equal")
  const [amountStr, setAmountStr] = useState(defaultAmountStr)
  const [percentInputs, setPercentInputs] = useState<number[]>([])
  const [shareInputs, setShareInputs] = useState<number[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [payerInputs, setPayerInputs] = useState<{ userId: string; amountMinor: number }[]>([])
  const [localReceiptPreview, setLocalReceiptPreview] = useState<string | null>(null)
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false)
  const [justReset, setJustReset] = useState(false)

  // initialize once when members load (avoids demo fallback leaking into real trip)
  const initializedRef = useRef(false)
  useEffect(() => {
    if (initializedRef.current) return
    if (membersLoading) return
    if (!members.length) return
    if (expenseId) return // edit mode hydrates separately
    initializedRef.current = true
    const ids = members.map((m: any) => m.id)
    setSelectedIds(ids)
    const firstId = members.find((m) => m.id === session?.user.id)?.id ?? ""

    let restoredDraft: any = null
    try {
      const rawDraft = localStorage.getItem(draftKey)
      if (rawDraft) restoredDraft = JSON.parse(rawDraft)
    } catch {}

    const curDec = decimalsFor(baseCurrency)
    const fallbackAmount = ""
    const initAmount = restoredDraft?.amountStr || fallbackAmount
    const initMinor = parseCurrencyInput(initAmount, baseCurrency) ?? 0
    setAmountStr(initAmount)
    setPayerInputs([{ userId: firstId, amountMinor: initMinor }])
    setPercentInputs(ids.map(() => 0))
    setShareInputs(ids.map(() => 1))
    const alloc = allocateEqual(initMinor, ids.length)
    setValue("amountMinor", initMinor as any)
    setValue("payers", [{ userId: firstId, amountPaidMinor: initMinor }] as any)
    setValue("splits", ids.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })) as any)

    if (restoredDraft) {
      if (restoredDraft.description) setValue("description", restoredDraft.description)
      if (restoredDraft.category) setValue("category", restoredDraft.category)
      if (restoredDraft.notes) setValue("notes", restoredDraft.notes)
      if (restoredDraft.expenseDate) setValue("expenseDate", restoredDraft.expenseDate)
      if (restoredDraft.selectedIds) setSelectedIds(restoredDraft.selectedIds)
      if (restoredDraft.payerInputs) { setPayerInputs(restoredDraft.payerInputs); setValue("payers", restoredDraft.payerInputs.map((p: any) => ({ userId: p.userId, amountPaidMinor: p.amountMinor }))) }
      if (restoredDraft.splits) setValue("splits", restoredDraft.splits)
      if (restoredDraft.splitMode) setSplitMode(restoredDraft.splitMode)
      if (restoredDraft.percentInputs) setPercentInputs(restoredDraft.percentInputs)
      if (restoredDraft.shareInputs) setShareInputs(restoredDraft.shareInputs)
      if (restoredDraft.receiptPath) setValue("receiptPath", restoredDraft.receiptPath)
      if (restoredDraft.newExpenseId) newExpenseIdRef.current = restoredDraft.newExpenseId
    }
  }, [membersLoading, members.length, expenseId, draftKey, baseCurrency])

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    clearErrors,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<Form>({
    mode: "onChange",
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      tripId: tripId!,
      currency: baseCurrency,
      category: "food",
      expenseDate: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
      amountMinor: defaultAmountMinor,
      payers: payerInputs.map((p) => ({ userId: p.userId, amountPaidMinor: p.amountMinor })),
      splits: selectedIds.map((id) => ({ userId: id, amountOwedMinor: 500 })),
      requestId: requestIdRef.current,
    } as any,
  })

  const currentCategory = watch("category")
  const watchedReceiptPath = watch("receiptPath") as string | null | undefined
  const isPdfReceipt = typeof watchedReceiptPath === "string" && watchedReceiptPath.toLowerCase().endsWith(".pdf")

  useEffect(() => {
    if (!watchedReceiptPath || localReceiptPreview || isPdfReceipt || !getSupabase()) {
      setSignedReceiptUrl(null)
      setLoadingReceiptPreview(false)
      return
    }
    let cancelled = false
    setLoadingReceiptPreview(true)
    Promise.resolve()
      .then(() => getSignedReceiptUrl(watchedReceiptPath))
      .then((url) => {
        if (!cancelled) setSignedReceiptUrl(url)
      })
      .catch(() => {
        if (!cancelled) setSignedReceiptUrl(null)
      })
      .finally(() => {
        if (!cancelled) setLoadingReceiptPreview(false)
      })
    return () => {
      cancelled = true
    }
  }, [watchedReceiptPath, localReceiptPreview, isPdfReceipt])

  useEffect(() => {
    return () => {
      if (localReceiptPreview) URL.revokeObjectURL(localReceiptPreview)
    }
  }, [localReceiptPreview])

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!savedDescription && justReset) {
      document.getElementById("exp-desc")?.focus()
    }
  }, [savedDescription, justReset])

  // hydrate edit
  useEffect(() => {
    if (!expenseId || !existing || initializedRef.current) return
    initializedRef.current = true
    setSplitMode("exact")
    const amt = (existing as any).amount_minor ?? 1000
    const curDec = baseCurrency === "JPY" ? 0 : 2
    setAmountStr((amt / Math.pow(10, curDec)).toFixed(curDec))
    const payers = ((existing as any).expense_payers ?? []).map((p: any) => ({ userId: p.user_id, amountPaidMinor: p.amount_paid_minor }))
    const splits = ((existing as any).expense_splits ?? []).map((s: any) => ({ userId: s.user_id, amountOwedMinor: s.amount_owed_minor }))
    setSelectedIds(splits.map((s: any) => s.userId))
    setPayerInputs(payers.length ? payers.map((p: any) => ({ userId: p.userId, amountMinor: p.amountPaidMinor })) : payerInputs)
    reset({
      description: (existing as any).description,
      amountMinor: amt,
      currency: (existing as any).currency ?? baseCurrency,
      category: (existing as any).category ?? "food",
      expenseDate: (existing as any).expense_date ?? new Date().toISOString().slice(0, 10),
      notes: (existing as any).notes ?? "",
      receiptPath: (existing as any).receipt_path ?? null,
      payers: payers.length ? payers : [{ userId: members[0]?.id, amountPaidMinor: amt }],
      splits,
      requestId: requestIdRef.current,
      tripId: tripId!,
      expenseId,
      expectedUpdatedAt: (existing as any).updated_at ?? null,
    } as any)
    try {
      const raw = localStorage.getItem(draftKey)
      if (raw) {
        const draft = JSON.parse(raw)
        if (draft.description != null) setValue("description", draft.description, { shouldDirty: true })
        if (draft.notes != null) setValue("notes", draft.notes, { shouldDirty: true })
        if (draft.category) setValue("category", draft.category, { shouldDirty: true })
        if (draft.expenseDate) setValue("expenseDate", draft.expenseDate, { shouldDirty: true })
        if (draft.amountStr != null) { setAmountStr(draft.amountStr); setValue("amountMinor", parseCurrencyInput(draft.amountStr, baseCurrency) ?? 0, { shouldDirty: true }) }
        if (draft.selectedIds) setSelectedIds(draft.selectedIds)
        if (draft.payerInputs) { setPayerInputs(draft.payerInputs); setValue("payers", draft.payerInputs.map((p: any) => ({ userId: p.userId, amountPaidMinor: p.amountMinor })), { shouldDirty: true }) }
        if (draft.splits) setValue("splits", draft.splits, { shouldDirty: true })
        if (draft.splitMode) setSplitMode(draft.splitMode)
        if (draft.percentInputs) setPercentInputs(draft.percentInputs)
        if (draft.shareInputs) setShareInputs(draft.shareInputs)
        if (draft.receiptPath !== undefined) setValue("receiptPath", draft.receiptPath, { shouldDirty: true })
        if (draft.expectedUpdatedAt) setValue("expectedUpdatedAt", draft.expectedUpdatedAt)
      }
    } catch {}
  }, [existing, expenseId, reloadVersion])

  // keep currency in sync with trip
  useEffect(() => {
    if (baseCurrency) setValue("currency", baseCurrency as any)
  }, [baseCurrency])

  // warn on leave when dirty — spec §7.6
  useEffect(() => {
    if (!isDirty) return
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", h)
    return () => window.removeEventListener("beforeunload", h)
  }, [isDirty])

  const blocker = useBlocker(isDirty && !isSubmitting)

  const watchedSplits = watch("splits") as any[] | undefined
  const amountMinor = parseCurrencyInput(amountStr, baseCurrency) ?? 0
  const invalidMembers = !!tripMembers && [...selectedIds, ...payerInputs.map((p) => p.userId)].some((id) => !!id && !members.some((m) => m.id === id))
  const totalPaid = payerInputs.reduce((s, p) => s + p.amountMinor, 0)
  const totalAllocatedMinor = (watchedSplits ?? []).reduce((s: number, v: any) => s + (Number(v.amountOwedMinor) || 0), 0)

  function syncSplitsToForm(next: { userId: string; amountOwedMinor: number }[]) {
    setValue("splits", next as any, { shouldDirty: true, shouldValidate: true })
    const newTotal = next.reduce((s, v) => s + (Number(v.amountOwedMinor) || 0), 0)
    if (newTotal === amountMinor) {
      clearErrors("splits")
    }
  }

  function equalize(ids = selectedIds) {
    const alloc = allocateEqual(amountMinor, ids.length)
    syncSplitsToForm(ids.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] ?? 0 })))
  }

  function switchSplitMode(nextMode: "equal" | "exact" | "percent" | "shares") {
    setSplitMode(nextMode)
    if (nextMode === "equal") {
      equalize(selectedIds)
    } else if (nextMode === "exact") {
      const alloc = allocateEqual(amountMinor, selectedIds.length)
      const nextSplits = selectedIds.map((id, i) => ({
        userId: id,
        amountOwedMinor: alloc[i] ?? 0,
      }))
      syncSplitsToForm(nextSplits)
    } else if (nextMode === "percent") {
      let nextPercents = [...percentInputs]
      const sum = nextPercents.reduce((a, b) => a + b, 0)
      if (nextPercents.length !== selectedIds.length || Math.abs(sum - 100) > 0.001) {
        if (selectedIds.length > 0) {
          const basePct = Math.floor(100 / selectedIds.length)
          const remPct = 100 - basePct * selectedIds.length
          nextPercents = selectedIds.map((_, i) => basePct + (i < remPct ? 1 : 0))
        } else {
          nextPercents = []
        }
        setPercentInputs(nextPercents)
      }
      const alloc = allocatePercent(amountMinor, nextPercents)
      if (alloc) {
        syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
      }
    } else if (nextMode === "shares") {
      let nextShares = [...shareInputs]
      if (nextShares.length !== selectedIds.length || nextShares.some((s) => s <= 0)) {
        nextShares = selectedIds.map(() => 1)
        setShareInputs(nextShares)
      }
      const alloc = allocateShares(amountMinor, nextShares)
      if (alloc) {
        syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
      }
    }
  }

  function handlePercentChange(idx: number, val: number) {
    const next = [...percentInputs]
    next[idx] = val
    setPercentInputs(next)
    const alloc = allocatePercent(amountMinor, next)
    if (alloc) {
      syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
    } else {
      const raw = next.map((p) => Math.round((amountMinor * (p || 0)) / 100))
      syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: raw[i] })))
    }
  }

  function handleSharesChange(idx: number, val: number) {
    const next = [...shareInputs]
    next[idx] = val
    setShareInputs(next)
    const alloc = allocateShares(amountMinor, next)
    if (alloc) {
      syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
    } else {
      syncSplitsToForm(selectedIds.map((id) => ({ userId: id, amountOwedMinor: 0 })))
    }
  }

  function applyParticipantSelection(nextIds: string[]) {
    setSelectedIds(nextIds)
    if (nextIds.length === 0) {
      setPercentInputs([])
      setShareInputs([])
      syncSplitsToForm([])
      return
    }

    if (splitMode === "equal") {
      setPercentInputs(nextIds.map(() => 0))
      setShareInputs(nextIds.map(() => 1))
      equalize(nextIds)
    } else if (splitMode === "shares") {
      const nextShares = nextIds.map((id) => {
        const prevIdx = selectedIds.indexOf(id)
        return prevIdx !== -1 && shareInputs[prevIdx] !== undefined ? shareInputs[prevIdx] : 1
      })
      setShareInputs(nextShares)
      const alloc = allocateShares(amountMinor, nextShares)
      if (alloc) {
        syncSplitsToForm(nextIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
      }
    } else if (splitMode === "percent") {
      const nextPercents = nextIds.map((id) => {
        const prevIdx = selectedIds.indexOf(id)
        return prevIdx !== -1 && percentInputs[prevIdx] !== undefined ? percentInputs[prevIdx] : 0
      })
      setPercentInputs(nextPercents)
      const alloc = allocatePercent(amountMinor, nextPercents)
      if (alloc) {
        syncSplitsToForm(nextIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
      }
    } else if (splitMode === "exact") {
      const curSplits = (watch("splits") as any[]) ?? []
      const nextSplits = nextIds.map((id) => {
        const existingSplit = curSplits.find((s) => s.userId === id)
        return {
          userId: id,
          amountOwedMinor: existingSplit?.amountOwedMinor ?? 0,
        }
      })
      syncSplitsToForm(nextSplits)
    }
  }

  function toggleParticipant(id: string) {
    const next = selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]
    applyParticipantSelection(next)
  }

  function selectAllMembers() {
    const allIds = members.map((m: any) => m.id)
    applyParticipantSelection(allIds)
  }

  function clearSelectedMembers() {
    applyParticipantSelection([])
  }

  function invertSelectedMembers() {
    const allIds = members.map((m: any) => m.id)
    const inverted = allIds.filter((id: string) => !selectedIds.includes(id))
    applyParticipantSelection(inverted)
  }

  // init percent/shares when amount changes in equal mode
  useEffect(() => {
    if (splitMode === "equal" && selectedIds.length && !expenseId && amountMinor > 0) equalize()
  }, [amountMinor, selectedIds.length, splitMode])

  // sync single payer amount with total amount
  useEffect(() => {
    if (payerInputs.length === 1 && payerInputs[0].amountMinor !== amountMinor) {
      const next = [{ userId: payerInputs[0].userId, amountMinor }]
      setPayerInputs(next)
      setValue("payers", next.map((x) => ({ userId: x.userId, amountPaidMinor: x.amountMinor })) as any, { shouldValidate: true })
    }
  }, [amountMinor, payerInputs.length])

  // clear payer and split errors when totals match exactly
  useEffect(() => {
    if (totalPaid === amountMinor && errors.payers) {
      clearErrors("payers")
    }
  }, [totalPaid, amountMinor, errors.payers, clearErrors])

  useEffect(() => {
    if (totalAllocatedMinor === amountMinor && errors.splits) {
      clearErrors("splits")
    }
  }, [totalAllocatedMinor, amountMinor, errors.splits, clearErrors])

  // auto-save draft on input change
  const currentDesc = watch("description")
  const currentNotes = watch("notes")
  const currentDate = watch("expenseDate")
  useEffect(() => {
    if (!initializedRef.current) return
    if (!currentDesc && !currentNotes && amountStr === "") return
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          description: currentDesc,
          notes: currentNotes,
          category: currentCategory,
          expenseDate: currentDate,
          amountStr, selectedIds, payerInputs, splits: watchedSplits, splitMode, percentInputs, shareInputs, receiptPath: watch("receiptPath"), expectedUpdatedAt: watch("expectedUpdatedAt"), newExpenseId: newExpenseIdRef.current,
        })
      )
    } catch {}
  }, [currentDesc, currentNotes, currentCategory, currentDate, amountStr, expenseId, draftKey, baseCurrency, selectedIds, payerInputs, watchedSplits, splitMode, percentInputs, shareInputs, watch("receiptPath")])

  async function onSubmit(v: Form) {
    try {
      if (isArchived) throw new Error("This trip is read-only.")
      if (invalidMembers) throw new Error("A saved participant or payer is no longer a trip member. Update the allocation before saving.")
      if (!getSupabase()) throw new Error("Demo mode is read-only.")
      if (isUploadingReceipt) throw new Error("Wait for the receipt upload to finish.")
      if (parseCurrencyInput(amountStr, baseCurrency) === null) throw new Error("Enter a valid amount.")
      if (splitMode === "percent" && Math.abs(percentInputs.reduce((a, b) => a + b, 0) - 100) > 0.001) throw new Error("Percent total must equal 100%")
      if (splitMode === "shares" && shareInputs.reduce((a, b) => a + b, 0) <= 0) throw new Error("Shares must have at least one positive")
      const submitted = snapshotExpense({
        ...v,
        tripId: tripId!,
        expenseId,
        newExpenseId: expenseId ? undefined : newExpenseIdRef.current,
        amountMinor,
        currency: v.currency.toUpperCase(),
        payers: payerInputs.map((p) => ({ userId: p.userId, amountPaidMinor: p.amountMinor })),
        splits: (watch("splits") as any) ?? [],
        requestId: requestIdRef.current,
      } as SaveExpenseInput)
      // If storage is unavailable, do not send a request that cannot be recovered after refresh.
      try { localStorage.setItem(pendingKey, JSON.stringify(submitted)) } catch { setStorageUnavailable(true) }
      saveAttemptedRef.current = true
      try {
        await save.mutateAsync(submitted)
      } catch (failure) {
        if (isDefinitiveExpenseRejection(failure)) { try { localStorage.removeItem(pendingKey) } catch {} saveAttemptedRef.current = false }
        else setPendingSave(submitted)
        throw failure
      }
      try { localStorage.removeItem(pendingKey) } catch {}

      try {
        localStorage.removeItem(draftKey)
      } catch {}

      if (!expenseId) {
        reset(v)
        setSavedDescription(v.description)
      } else {
        navigate(`/trips/${tripId}/expenses`)
      }
    } catch (e: any) {
      const msg = String(e.message ?? "")
      if (msg.includes("CONFLICT stale_expense") || msg.includes("CONFLICT")) {
        setConflict(true)
        setErr("Someone else updated this expense while you were editing. Your changes were kept — please refresh the latest values and save again.")
        return
      }
      setErr(msg)
    }
  }

  function handleRemoveReceipt() {
    if (localReceiptPreview) URL.revokeObjectURL(localReceiptPreview)
    setLocalReceiptPreview(null)
    setSignedReceiptUrl(null)
    setLoadingReceiptPreview(false)
    if (fileInputRef.current) fileInputRef.current.value = ""
    if (uploadedReceiptRef.current && !saveAttemptedRef.current) {
      void removeReceipt(uploadedReceiptRef.current).catch(() => {})
    }
    uploadedReceiptRef.current = null
    setReceiptError(null)
    setValue("receiptPath", null as any, { shouldDirty: true })
  }

  function handleAddAnother() {
    const nextRequestId = crypto.randomUUID()
    requestIdRef.current = nextRequestId
    newExpenseIdRef.current = crypto.randomUUID()
    uploadedReceiptRef.current = null
    saveAttemptedRef.current = false

    const ids = members.map((m: any) => m.id)
    const firstId = members.find((m) => m.id === session?.user.id)?.id ?? ""
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    const initialPayers = [{ userId: firstId, amountMinor: defaultAmountMinor }]
    const initialSplits = ids.map((id) => ({ userId: id, amountOwedMinor: 0 }))

    if (localReceiptPreview) URL.revokeObjectURL(localReceiptPreview)
    setLocalReceiptPreview(null)
    setSignedReceiptUrl(null)
    setLoadingReceiptPreview(false)
    if (fileInputRef.current) fileInputRef.current.value = ""

    setAmountStr(defaultAmountStr)
    setSplitMode("equal")
    setSelectedIds(ids)
    setPayerInputs(initialPayers)
    setPercentInputs(ids.map(() => 0))
    setShareInputs(ids.map(() => 1))
    setReceiptError(null)
    setIsUploadingReceipt(false)
    setErr(null)
    setConflict(false)

    try { localStorage.removeItem(draftKey) } catch {}

    reset({
      tripId: tripId!,
      description: "",
      notes: "",
      currency: baseCurrency,
      category: "food",
      expenseDate: today,
      amountMinor: defaultAmountMinor,
      receiptPath: null,
      payers: [{ userId: firstId, amountPaidMinor: defaultAmountMinor }],
      splits: initialSplits,
      requestId: nextRequestId,
    } as any)

    setSavedDescription(null)
    setJustReset(true)
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current)
    resetTimerRef.current = window.setTimeout(() => {
      setJustReset(false)
      resetTimerRef.current = null
    }, 1200)
  }

  if (pendingSave) return <div className="mx-auto max-w-lg rounded-2xl border border-hair bg-surface p-6 space-y-4" role="alert">
    <h1 className="text-xl font-bold">Confirm your expense was saved</h1>
    {storageUnavailable && <p>Browser storage is unavailable. Keep this page open to retry; recovery will not survive a refresh.</p>}
    <p>The save response was interrupted. The expense may already be saved. Retry the same request before changing it to avoid recording a different amount.</p>
    <p className="font-semibold">{pendingSave.description} · {formatMinor(pendingSave.amountMinor, pendingSave.currency)}</p>
    {err && <p>{err}</p>}
    <button type="button" disabled={save.isPending} onClick={async () => {
      setErr(null)
      try {
        await save.mutateAsync(pendingSave)
        try { localStorage.removeItem(pendingKey); localStorage.removeItem(draftKey) } catch {}
        setPendingSave(null)
        if (expenseId) navigate(`/trips/${tripId}/expenses/${expenseId}`)
        else {
          reset()
          setSavedDescription(pendingSave.description)
        }
      } catch (failure) {
        // A later rejection cannot prove the earlier uncertain request did not commit.
        setErr(String((failure as { message?: string })?.message ?? "Could not confirm the save. Try again."))
      }
    }} className="min-h-11 rounded-xl bg-brand px-4 text-white font-semibold">{save.isPending ? "Checking…" : "Retry same save"}</button>
  </div>
  if (savedDescription) return <div className="mx-auto max-w-lg rounded-2xl border border-hair bg-surface p-6 space-y-4" role="status"><h1 className="text-xl font-bold">Expense saved</h1><p>{savedDescription} was added.</p><div className="flex gap-3"><button type="button" onClick={handleAddAnother} className="min-h-11 rounded-xl bg-brand px-4 text-white font-semibold">Add another</button><Link to={`/trips/${tripId}/expenses`} className="min-h-11 rounded-xl border border-hair px-4 py-3 font-semibold">View expenses</Link></div></div>
  if (expenseId && existingLoading) return <FormSkeleton />
  if (expenseId && existingError && !existing) return <div role="alert">Could not load this expense. <button type="button" onClick={() => refetchExisting()}>Retry</button></div>

  const perPersonAmount = selectedIds.length > 0 ? Math.round(amountMinor / selectedIds.length) : 0

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link
        to={`/trips/${tripId}/expenses`}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-soft hover:text-ink transition-colors active:scale-[0.98]"
      >
        <ArrowLeft size={14} /> Back to expenses
      </Link>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6 rounded-2xl border border-hair bg-surface p-5 sm:p-6 shadow-2xs" aria-labelledby="expense-form-title">
        <div className="flex items-center justify-between gap-3 border-b border-hair pb-4">
          <div>
            <h1 id="expense-form-title" className="text-xl font-bold tracking-tight text-ink">{expenseId ? "Edit expense" : "Add expense"}</h1>
            <p className="text-xs text-ink-soft">Enter details to split costs with your group</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isDirty && (
              <span
                role="status"
                className="inline-flex items-center gap-1.5 rounded-full border border-hair bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-soft"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden="true" />
                Unsaved
              </span>
            )}
            <Link to={`/trips/${tripId}/expenses`} className="rounded-xl px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-canvas hover:text-ink transition-colors active:scale-[0.98]">Cancel</Link>
          </div>
        </div>

      {invalidMembers && <div role="alert" className="text-sm text-owe">A saved participant or payer is no longer a trip member. Remove them and review the allocation before saving. <button type="button" className="min-h-11 font-semibold underline" onClick={() => {
        const validIds = new Set(members.map((m) => m.id))
        setSelectedIds(selectedIds.filter((id) => validIds.has(id)))
        const nextPayers = payerInputs.filter((p) => validIds.has(p.userId))
        setPayerInputs(nextPayers.length ? nextPayers : [{ userId: "", amountMinor }])
        setValue("payers", nextPayers.map((p) => ({ userId: p.userId, amountPaidMinor: p.amountMinor })), { shouldDirty: true, shouldValidate: true })
        setValue("splits", (watchedSplits ?? []).filter((split: any) => validIds.has(split.userId)), { shouldDirty: true, shouldValidate: true })
        setSplitMode("exact")
      }}>Remove unavailable members</button></div>}
      {storageUnavailable && <p role="status">Browser storage is unavailable; recovery will not survive a refresh.</p>}
      {isArchived && <p role="alert" className="rounded-xl border border-hair bg-canvas/80 px-4 py-2.5 text-sm font-semibold text-ink-soft">Archived — read-only. No edits allowed.</p>}

      {/* Section 1: General Info */}
      <div className="space-y-3">
        <label htmlFor="exp-desc" className="block text-xs font-bold uppercase tracking-wider text-ink-soft">Description
          <input
            id="exp-desc"
            {...register("description")}
            className={`mt-1 w-full min-h-11 rounded-xl border bg-canvas/40 focus:bg-surface px-3.5 py-2.5 text-sm outline-none transition-all duration-200 placeholder:text-ink-faint ${
              justReset
                ? "border-emerald-500 ring-2 ring-emerald-500/30 bg-emerald-50/20 dark:bg-emerald-950/20"
                : "border-hair focus:border-brand focus:ring-1 focus:ring-brand"
            }`}
            placeholder="e.g. Beach dinner"
            aria-invalid={!!errors.description}
          />
          {errors.description && <span className="mt-1 block text-xs text-owe font-semibold" role="alert">{errors.description.message}</span>}
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label htmlFor="exp-amount" className="block text-xs font-bold uppercase tracking-wider text-ink-soft">Amount ({baseCurrency})
            <input
              id="exp-amount"
              value={amountStr}
              onChange={(e) => {
                const newStr = e.target.value
                setAmountStr(newStr)
                const minor = parseCurrencyInput(newStr, baseCurrency)
                if (minor !== null) {
                  setValue("amountMinor", minor as any, { shouldValidate: true, shouldDirty: true })
                  if (payerInputs.length === 1) {
                    const nextPayers = [{ userId: payerInputs[0].userId, amountMinor: minor }]
                    setPayerInputs(nextPayers)
                    setValue("payers", nextPayers.map((x) => ({ userId: x.userId, amountPaidMinor: x.amountMinor })) as any, { shouldValidate: true, shouldDirty: true })
                    clearErrors("payers")
                  }
                  if (splitMode === "equal") {
                    const alloc = allocateEqual(minor, selectedIds.length)
                    syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] ?? 0 })))
                  } else if (splitMode === "percent") {
                    const alloc = allocatePercent(minor, percentInputs)
                    if (alloc) {
                      syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
                    } else {
                      const raw = percentInputs.map((p) => Math.round((minor * (p || 0)) / 100))
                      syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: raw[i] })))
                    }
                  } else if (splitMode === "shares") {
                    const alloc = allocateShares(minor, shareInputs)
                    if (alloc) {
                      syncSplitsToForm(selectedIds.map((id, i) => ({ userId: id, amountOwedMinor: alloc[i] })))
                    } else {
                      syncSplitsToForm(selectedIds.map((id) => ({ userId: id, amountOwedMinor: 0 })))
                    }
                  }
                }
              }}
              placeholder={dec === 0 ? "1200" : "1250.50"}
              className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-canvas/40 focus:bg-surface px-3.5 py-2.5 text-base font-semibold font-mono tabular-nums tnum focus:border-brand focus:ring-1 focus:ring-brand outline-none transition-all placeholder:text-ink-faint"
              aria-describedby="exp-amount-hint"
              inputMode="decimal"
            />
            <span id="exp-amount-hint" className="mt-1 block text-[11px] font-mono tnum text-ink-faint">Preview: {formatMinor(amountMinor, baseCurrency)}</span>
            {errors.amountMinor && <span className="text-xs text-owe font-semibold" role="alert">{errors.amountMinor.message}</span>}
          </label>
          <input type="hidden" {...register("amountMinor", { valueAsNumber: true })} />
          <label htmlFor="exp-date" className="block text-xs font-bold uppercase tracking-wider text-ink-soft">Expense Date
            <input id="exp-date" type="date" {...register("expenseDate")} className="mt-1 w-full min-h-11 rounded-xl border border-hair bg-canvas/40 focus:bg-surface px-3.5 py-2.5 text-sm focus:border-brand focus:ring-1 focus:ring-brand outline-none transition-all text-ink" />
          </label>
          <input id="exp-currency" {...register("currency")} readOnly className="sr-only" aria-hidden="true" tabIndex={-1} />
        </div>
      </div>

      {/* Section 2: Visual Category Selector */}
      <div className="space-y-2">
        <label className="block text-xs font-bold uppercase tracking-wider text-ink-soft">Category</label>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {CATEGORIES.map((cat) => {
            const isSelected = currentCategory === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setValue("category", cat.id as any, { shouldDirty: true })}
                aria-pressed={isSelected}
                className={`flex flex-col items-center justify-center rounded-xl border p-2.5 text-xs transition-all duration-150 ease-spring active:scale-[0.98] ${
                  isSelected
                    ? "border-brand bg-brand-soft text-brand font-bold shadow-xs ring-1 ring-brand/30"
                    : "border-hair bg-canvas/40 text-ink-soft hover:bg-canvas hover:border-hair-glass"
                }`}
              >
                <span className="text-lg">{cat.icon}</span>
                <span className="mt-1 font-medium">{cat.label}</span>
              </button>
            )
          })}
        </div>
        <input type="hidden" {...register("category")} />
      </div>

      {/* Section 3: Payers Section */}
      <div className="rounded-2xl border border-hair bg-canvas/40 p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-ink-soft">Paid By</span>
          <span className="text-xs font-medium font-mono tnum text-ink-soft">
            Total {formatMinor(totalPaid, baseCurrency)} / {formatMinor(amountMinor, baseCurrency)}{" "}
            {totalPaid === amountMinor ? <span className="text-emerald-600 font-bold">✓</span> : <span className="text-owe font-semibold">({formatMinor(amountMinor - totalPaid, baseCurrency)} left)</span>}
          </span>
        </div>
        {payerInputs.map((p, i) => {
          const currentMember = members.find((m: any) => m.id === p.userId)
          return (
            <div key={`${p.userId}-${i}`} className="flex gap-2 items-center p-2 rounded-xl bg-surface border border-hair shadow-2xs">
              <UserAvatar id={p.userId} name={currentMember?.name} size="xs" />
              <select
                value={p.userId}
                onChange={(e) => {
                  const next = [...payerInputs]
                  const newUserId = e.target.value
                  next[i] = {
                    userId: newUserId,
                    amountMinor: payerInputs.length === 1 ? amountMinor : next[i].amountMinor,
                  }
                  setPayerInputs(next)
                  setValue("payers", next.map((x) => ({ userId: x.userId, amountPaidMinor: x.amountMinor })) as any, { shouldValidate: true })
                }}
                className="flex-1 min-w-0 min-h-10 rounded-lg border border-hair bg-canvas/40 px-3 text-sm font-medium outline-none focus:border-brand focus:bg-surface text-ink transition-all"
              >
                <option value="">Select payer</option>
                {members.map((m: any) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
              <input
                type="text"
                inputMode="decimal"
                value={p.amountMinor === 0 ? "" : String(fromMinor(p.amountMinor, dec))}
                placeholder={dec === 0 ? "0" : "0.00"}
                onChange={(e) => {
                  const minor = parseCurrencyInput(e.target.value, baseCurrency)
                  const next = [...payerInputs]
                  next[i] = { ...next[i], amountMinor: minor ?? 0 }
                  setPayerInputs(next)
                  const nextPayers = next.map((x) => ({ userId: x.userId, amountPaidMinor: x.amountMinor }))
                  setValue("payers", nextPayers as any, { shouldDirty: true })
                  const newTotalPaid = next.reduce((s, p) => s + p.amountMinor, 0)
                  if (newTotalPaid === amountMinor) {
                    clearErrors("payers")
                  }
                }}
                className="w-24 sm:w-32 shrink-0 min-h-10 rounded-lg border border-hair bg-canvas/40 px-3 text-sm font-semibold font-mono tabular-nums tnum outline-none focus:border-brand focus:ring-1 focus:ring-brand focus:bg-surface text-ink transition-all placeholder:text-ink-faint"
                aria-label={`Payer amount for ${currentMember?.name ?? p.userId}`}
              />
              {payerInputs.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const next = payerInputs.filter((_, idx) => idx !== i)
                    const updated = next.length ? next : [{ userId: members[0].id, amountMinor: amountMinor }]
                    setPayerInputs(updated)
                    setValue("payers", updated.map((x) => ({ userId: x.userId, amountPaidMinor: x.amountMinor })) as any, { shouldDirty: true })
                    if (updated.reduce((s, p) => s + p.amountMinor, 0) === amountMinor) {
                      clearErrors("payers")
                    }
                  }}
                  className="min-h-10 w-8 flex items-center justify-center rounded-lg text-ink-faint hover:text-owe hover:bg-owe-soft/40 active:scale-95 font-bold transition-colors"
                >
                  ×
                </button>
              )}
            </div>
          )
        })}
        <button
          type="button"
          onClick={() => setPayerInputs([...payerInputs, { userId: members[0].id, amountMinor: 0 }])}
          className="text-xs font-bold text-brand hover:underline active:scale-[0.98] transition-transform inline-flex items-center gap-1"
        >
          + Add multiple payers
        </button>
        {errors.payers && totalPaid !== amountMinor && (
          <p className="text-xs text-owe font-semibold" role="alert">
            {(errors.payers as any).message ?? "Payer sum must equal total"}
          </p>
        )}
      </div>

      {/* Section 4: Split Section */}
      <div className="rounded-2xl border border-hair bg-canvas/40 p-4 space-y-3.5 shadow-2xs">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-ink-soft">Split Between</span>
            {splitMode === "equal" && selectedIds.length > 0 && (
              <span className="ml-2 inline-block rounded-full bg-brand/10 border border-brand/20 px-2.5 py-0.5 text-[11px] font-bold font-mono text-brand tnum">
                {formatMinor(perPersonAmount, baseCurrency)} / person
              </span>
            )}
          </div>
          <div className="flex items-center p-1 rounded-xl bg-canvas border border-hair" role="group" aria-label="Split mode">
            {(["equal", "exact", "percent", "shares"] as const).map((m) => {
              const isActive = splitMode === m
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchSplitMode(m)}
                  aria-pressed={isActive}
                  className={`min-h-8 rounded-lg px-2.5 text-xs font-semibold capitalize transition-all duration-150 ease-spring active:scale-[0.98] ${
                    isActive
                      ? "bg-brand text-white shadow-xs font-bold"
                      : "text-ink-soft hover:text-ink hover:bg-surface/60"
                  }`}
                >
                  {m}
                </button>
              )
            })}
          </div>
        </div>

        {/* Member Chips Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-ink-soft">
            <span>Participants ({selectedIds.length} of {members.length})</span>
            <div className="flex items-center gap-1.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={selectAllMembers}
                aria-label="Select all"
                className="rounded-lg border border-hair bg-surface px-2.5 py-1 text-brand shadow-2xs hover:bg-brand-soft/40 hover:border-brand/30 active:scale-[0.98] transition-all duration-150 ease-spring"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={invertSelectedMembers}
                aria-label="Invert"
                className="rounded-lg border border-hair bg-surface px-2.5 py-1 text-ink-soft shadow-2xs hover:bg-canvas hover:text-ink hover:border-hair-glass active:scale-[0.98] transition-all duration-150 ease-spring"
              >
                Invert
              </button>
              <button
                type="button"
                onClick={clearSelectedMembers}
                aria-label="Clear"
                className="rounded-lg border border-hair bg-surface px-2.5 py-1 text-ink-faint shadow-2xs hover:bg-owe-soft/50 hover:text-owe hover:border-owe/30 active:scale-[0.98] transition-all duration-150 ease-spring"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {members.map((m: any) => {
              const isSelected = selectedIds.includes(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => toggleParticipant(m.id)}
                  aria-pressed={isSelected}
                  aria-label={m.name}
                  className={`group flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-150 ease-spring active:scale-[0.98] ${
                    isSelected
                      ? "border-brand bg-brand text-white shadow-xs ring-1 ring-brand/30"
                      : "border-hair bg-surface text-ink-soft hover:bg-canvas hover:border-hair-glass"
                  }`}
                >
                  <UserAvatar
                    id={m.id}
                    name={m.name}
                    size="xs"
                    className={isSelected ? "ring-2 ring-white/80" : ""}
                  />
                  <span>{m.name}</span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold transition-transform ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-canvas text-ink-faint group-hover:bg-hair"
                    }`}
                  >
                    {isSelected ? "✓" : "+"}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Custom Split Inputs */}
        {splitMode !== "equal" && (
          <div className="space-y-2.5 border-t border-hair pt-3.5 animate-in fade-in duration-200">
            {selectedIds.map((id, i) => {
              const member = members.find((m: any) => m.id === id)
              const memberName = member?.name ?? id.slice(0, 8)
              return (
                <div key={id} className="flex gap-2.5 items-center p-2 rounded-xl bg-surface border border-hair shadow-2xs">
                  <UserAvatar id={id} name={memberName} size="xs" />
                  <label htmlFor={`split-${i}`} className="w-28 text-xs font-semibold text-ink truncate cursor-pointer">
                    {memberName}
                  </label>
                  {splitMode === "exact" && (
                    <div className="relative flex-1">
                      <input
                        id={`split-${i}`}
                        type="text"
                        inputMode="decimal"
                        value={
                          (watchedSplits as any)?.[i]?.amountOwedMinor === undefined || (watchedSplits as any)?.[i]?.amountOwedMinor === 0
                            ? ""
                            : String(fromMinor((watchedSplits as any)?.[i]?.amountOwedMinor ?? 0, dec))
                        }
                        onChange={(e) => {
                          const minor = parseCurrencyInput(e.target.value, baseCurrency)
                          const cur = (watch("splits") as any) ?? []
                          const next = [...cur]
                          next[i] = { ...next[i], userId: id, amountOwedMinor: minor ?? 0 }
                          syncSplitsToForm(next)
                        }}
                        className="w-full min-h-10 rounded-lg border border-hair bg-canvas/40 px-3 text-sm font-semibold font-mono tabular-nums tnum outline-none focus:border-brand focus:ring-1 focus:ring-brand focus:bg-surface text-ink transition-all placeholder:text-ink-faint"
                        placeholder={dec === 0 ? "0" : "0.00"}
                      />
                    </div>
                  )}
                  {splitMode === "percent" && (
                    <div className="flex flex-1 items-center gap-1.5">
                      <input
                        id={`split-${i}`}
                        type="number"
                        value={percentInputs[i] ?? 0}
                        onChange={(e) => handlePercentChange(i, Number(e.target.value))}
                        className="flex-1 min-h-10 rounded-lg border border-hair bg-canvas/40 px-3 text-sm font-semibold font-mono tabular-nums tnum outline-none focus:border-brand focus:ring-1 focus:ring-brand focus:bg-surface text-ink transition-all placeholder:text-ink-faint"
                        placeholder="%"
                      />
                      <span className="rounded-md bg-canvas px-2 py-1 text-xs font-bold text-ink-soft border border-hair">%</span>
                    </div>
                  )}
                  {splitMode === "shares" && (
                    <div className="flex flex-1 items-center gap-1.5">
                      <input
                        id={`split-${i}`}
                        type="number"
                        value={shareInputs[i] ?? 1}
                        onChange={(e) => handleSharesChange(i, Number(e.target.value))}
                        className="flex-1 min-h-10 rounded-lg border border-hair bg-canvas/40 px-3 text-sm font-semibold font-mono tabular-nums tnum outline-none focus:border-brand focus:ring-1 focus:ring-brand focus:bg-surface text-ink transition-all placeholder:text-ink-faint"
                        placeholder="shares"
                      />
                      <span className="rounded-md bg-canvas px-2 py-1 text-xs font-bold text-ink-soft border border-hair">share(s)</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        <p className="text-[11px] text-ink-faint font-medium font-mono tnum">
          Allocated {formatMinor(totalAllocatedMinor, baseCurrency)} / {formatMinor(amountMinor, baseCurrency)}{" "}
          {totalAllocatedMinor === amountMinor ? (
            <span className="text-emerald-600 font-bold">✓</span>
          ) : (
            <span className="text-owe font-semibold">({formatMinor(amountMinor - totalAllocatedMinor, baseCurrency)} remaining)</span>
          )}
        </p>
        {errors.splits && totalAllocatedMinor !== amountMinor && (
          <p className="text-xs text-owe font-semibold" role="alert">
            {(errors.splits as any).message ?? "Split sum must equal total"}
          </p>
        )}
      </div>

      {/* Section 5: Receipt Upload & Preview */}
      <div className="rounded-2xl border border-hair bg-canvas/40 p-4 space-y-2.5 shadow-2xs">
        <label htmlFor="exp-receipt-file" className="block text-xs font-bold uppercase tracking-wider text-ink-soft">
          Receipt Attachment
        </label>
        <input
          ref={fileInputRef}
          id="exp-receipt-file"
          type="file"
          disabled={isUploadingReceipt || isArchived}
          accept="image/jpeg,image/png,image/webp,application/pdf"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try {
              validateReceiptFile(f)
              if (f.type.startsWith("image/")) {
                if (localReceiptPreview) URL.revokeObjectURL(localReceiptPreview)
                setLocalReceiptPreview(URL.createObjectURL(f))
              } else {
                if (localReceiptPreview) URL.revokeObjectURL(localReceiptPreview)
                setLocalReceiptPreview(null)
              }
              setSignedReceiptUrl(null)
              setIsUploadingReceipt(true)
              const expId = expenseId ?? newExpenseIdRef.current
              const path = await uploadReceipt(tripId!, expId, f)
              if (uploadedReceiptRef.current && !saveAttemptedRef.current) await removeReceipt(uploadedReceiptRef.current).catch(() => {})
              uploadedReceiptRef.current = path
              setReceiptError(null)
              setValue("receiptPath", path as any, { shouldDirty: true })
              setErr(null)
            } catch (err: any) {
              setReceiptError(err.message ?? "Receipt upload failed. Try again or remove the attachment.")
            } finally {
              setIsUploadingReceipt(false)
            }
          }}
          className="block w-full text-xs text-ink-soft file:mr-3 file:rounded-xl file:border-0 file:bg-brand file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-white file:cursor-pointer hover:file:opacity-90 transition-all"
        />
        <input type="hidden" {...register("receiptPath")} />
        {(localReceiptPreview || watchedReceiptPath) && (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-hair bg-surface p-2.5 shadow-2xs">
            <div className="flex items-center gap-3 min-w-0">
              {isPdfReceipt ? (
                <>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-hair bg-canvas text-brand">
                    <FileText size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">PDF receipt</p>
                    <p className="text-[11px] text-ink-soft">Document attached</p>
                  </div>
                </>
              ) : (localReceiptPreview || signedReceiptUrl) ? (
                <>
                  <img
                    src={localReceiptPreview ?? signedReceiptUrl!}
                    alt="Receipt preview"
                    className="h-20 w-20 shrink-0 rounded-xl object-cover border border-hair shadow-2xs"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">Receipt image</p>
                    <p className="text-[11px] text-ink-soft">Attached</p>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-hair bg-canvas text-ink-soft">
                    <ImageIcon size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">Receipt image</p>
                    <p className="text-[11px] text-ink-soft">{loadingReceiptPreview ? "Loading preview…" : "Attached"}</p>
                  </div>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={handleRemoveReceipt}
              aria-label="Remove receipt"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-owe/30 bg-owe/5 px-3 text-xs font-semibold text-owe hover:bg-owe/10 active:scale-[0.98] transition-all"
            >
              Remove
            </button>
          </div>
        )}
        {receiptError && <p role="alert" className="text-xs text-owe">{receiptError} <button type="button" onClick={() => setReceiptError(null)}>Dismiss</button></p>}
        {isUploadingReceipt && <p role="status" className="text-xs text-brand animate-pulse font-semibold">Uploading receipt…</p>}
      </div>

      {/* Section 6: Notes */}
      <div className="space-y-1">
        <label htmlFor="exp-notes" className="block text-xs font-bold uppercase tracking-wider text-ink-soft">Notes
          <textarea id="exp-notes" {...register("notes")} className="mt-1 w-full rounded-xl border border-hair bg-canvas/40 focus:bg-surface px-3.5 py-2.5 text-sm focus:border-brand focus:ring-1 focus:ring-brand outline-none transition-all placeholder:text-ink-faint text-ink" rows={2} maxLength={2000} placeholder="Additional details or reference notes" />
        </label>
        <span className="block text-right text-[11px] font-mono tnum text-ink-faint">{(watch("notes") as any ?? "").length}/2000</span>
      </div>

      {err && <p className="text-sm font-semibold text-owe" role="alert">{err}</p>}
      {conflict && <button type="button" onClick={() => setReloadConfirmOpen(true)} className="min-h-11 text-brand font-semibold">Reload latest expense</button>}
      
      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
        <button
          type="submit"
          disabled={isSubmitting || isArchived || existingLoading || isUploadingReceipt || !!receiptError || conflict || invalidMembers}
          aria-disabled={isArchived}
          className="flex-1 flex min-h-12 items-center justify-center rounded-xl bg-brand text-sm font-bold text-white shadow-sm hover:opacity-90 active:scale-[0.98] disabled:opacity-50 transition-all duration-150 ease-spring"
        >
          {isSubmitting
            ? "Saving…"
            : expenseId
            ? "Save changes"
            : "Save expense"}
        </button>

      </div>
    </form>

    <ConfirmDialog
      open={blocker.state === "blocked"}
      onClose={() => {
        if (blocker.state === "blocked") blocker.reset()
      }}
      onConfirm={async () => {
        if (uploadedReceiptRef.current && !saveAttemptedRef.current) {
          void removeReceipt(uploadedReceiptRef.current).catch(() => {})
        }
        try { localStorage.removeItem(draftKey) } catch {}
        if (blocker.state === "blocked") blocker.proceed()
      }}
      title="Discard unsaved changes?"
      description="You have unsaved edits on this expense. Leaving now will discard them."
      confirmLabel="Discard changes"
      danger
    />

    <ConfirmDialog
      open={reloadConfirmOpen}
      pending={reloadingConflict}
      onClose={() => {
        if (!reloadingConflict) setReloadConfirmOpen(false)
      }}
      onConfirm={async () => {
        setReloadingConflict(true)
        try {
          const result = await refetchExisting()
          if (result.data) {
            try { localStorage.removeItem(draftKey) } catch {}
            initializedRef.current = false
            setConflict(false)
            setErr(null)
            setReloadVersion((v) => v + 1)
            setReloadConfirmOpen(false)
          }
        } finally {
          setReloadingConflict(false)
        }
      }}
      title="Reload latest expense?"
      description="Discard your unsaved changes and load the latest saved version of this expense?"
      confirmLabel="Reload latest"
      danger
    />
    </div>
  )
}
