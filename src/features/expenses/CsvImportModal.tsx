import { useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Info,
  SlidersHorizontal,
  Upload,
  Users,
  X,
  XCircle,
} from "lucide-react"
import { formatMinor } from "@/lib/currency"
import { useToast } from "@/components/feedback/ToastProvider"
import { useImportExpensesBatch } from "./hooks"
import {
  buildImportPreview,
  detectCsvFormat,
  extractCsvParticipantNames,
  matchCsvNamesToMembers,
  MAX_IMPORT_ROWS,
  parseBatchRpcError,
  parseCsv,
  validateCsvFileSize,
  type CsvColumnMapping,
  type CsvFormat,
  type ImportPreviewRow,
  type ImportTripMember,
  type SplitwiseParticipantColumn,
} from "./csvImport"

export interface CsvImportModalProps {
  open: boolean
  onClose: () => void
  tripId: string
  baseCurrency: string
  members: ImportTripMember[]
  currentUserId?: string | null
}

const FORMAT_LABELS: Record<CsvFormat, string> = {
  splitwise: "Splitwise CSV detected",
  hissaab: "Hissaab CSV export detected",
  generic: "Custom CSV spreadsheet",
}

const CATEGORY_LABELS: Record<string, string> = {
  food: "Food",
  transport: "Transport",
  accommodation: "Accommodation",
  tickets: "Tickets",
  shopping: "Shopping",
  other: "Other",
}

function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID()
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === "x" ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function CsvImportModal({
  open,
  onClose,
  tripId,
  baseCurrency,
  members,
  currentUserId,
}: CsvImportModalProps) {
  const { toast } = useToast()
  const importMutation = useImportExpensesBatch(tripId)
  const prevFocus = useRef<HTMLElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [fileName, setFileName] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [headers, setHeaders] = useState<string[]>([])
  const [dataRows, setDataRows] = useState<string[][]>([])
  const [format, setFormat] = useState<CsvFormat>("generic")
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    date: null,
    description: null,
    category: null,
    amount: null,
    currency: null,
    paidBy: null,
    splitBetween: null,
    notes: null,
  })
  const [participantColumns, setParticipantColumns] = useState<SplitwiseParticipantColumn[]>([])
  const [showColumnMapper, setShowColumnMapper] = useState(false)
  const [memberMapping, setMemberMapping] = useState<Record<string, string>>({})
  const [defaultPayerId, setDefaultPayerId] = useState<string>(
    currentUserId ?? members[0]?.user_id ?? "",
  )
  const [deselectedRows, setDeselectedRows] = useState<Set<number>>(new Set())
  const [submitError, setSubmitError] = useState<{ message: string; rowIndex?: number } | null>(null)
  const [dragActive, setDragActive] = useState(false)

  // Stable requestId per batch payload so retrying an interrupted upload never duplicates rows
  const requestIdRef = useRef<string>(generateRequestId())
  const lastPayloadSignatureRef = useRef<string>("")

  useEffect(() => {
    if (!defaultPayerId && (currentUserId || members[0]?.user_id)) {
      setDefaultPayerId(currentUserId ?? members[0]?.user_id ?? "")
    }
  }, [currentUserId, members, defaultPayerId])

  useEffect(() => {
    if (!open) return
    prevFocus.current = document.activeElement as HTMLElement | null
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !importMutation.isPending) onClose()
      if (e.key === "Tab") {
        const dialog = document.getElementById("csv-import-dialog")
        if (!dialog) return
        const nodes = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
          ),
        ).filter((el) => !el.hasAttribute("disabled"))
        if (!nodes.length) return
        const first = nodes[0]
        const last = nodes[nodes.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener("keydown", handleKey)
    document.body.style.overflow = "hidden"
    const appRoot = document.getElementById("root")
    if (appRoot) appRoot.setAttribute("aria-hidden", "true")

    return () => {
      window.removeEventListener("keydown", handleKey)
      document.body.style.overflow = ""
      if (appRoot) appRoot.removeAttribute("aria-hidden")
      prevFocus.current?.focus()
    }
  }, [open, onClose, importMutation.isPending])

  const csvParticipantNames = useMemo(
    () => extractCsvParticipantNames(dataRows, format, mapping, participantColumns),
    [dataRows, format, mapping, participantColumns],
  )

  const preview = useMemo(() => {
    if (dataRows.length === 0) return null
    return buildImportPreview({
      dataRows,
      format,
      mapping,
      participantColumns,
      memberMapping,
      members,
      baseCurrency,
      defaultPayerId: defaultPayerId || null,
    })
  }, [dataRows, format, mapping, participantColumns, memberMapping, members, baseCurrency, defaultPayerId])

  const selectedRows = useMemo(() => {
    if (!preview) return []
    return preview.rows.filter((r) => r.status !== "skipped" && !deselectedRows.has(r.rowIndex))
  }, [preview, deselectedRows])

  const blockingSelectedRows = useMemo(
    () => selectedRows.filter((r) => r.status !== "valid"),
    [selectedRows],
  )

  const selectedTotalMinor = useMemo(
    () =>
      selectedRows.reduce(
        (sum, r) => sum + (r.status === "valid" && r.expense ? r.expense.amountMinor : 0),
        0,
      ),
    [selectedRows],
  )

  const unmappedParticipantNames = useMemo(
    () => csvParticipantNames.filter((name) => !memberMapping[name]),
    [csvParticipantNames, memberMapping],
  )

  function resetState() {
    setFileName(null)
    setFileError(null)
    setHeaders([])
    setDataRows([])
    setFormat("generic")
    setParticipantColumns([])
    setShowColumnMapper(false)
    setMemberMapping({})
    setDeselectedRows(new Set())
    setSubmitError(null)
    requestIdRef.current = generateRequestId()
    lastPayloadSignatureRef.current = ""
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  function handleCsvText(text: string, name: string) {
    const parsed = parseCsv(text)
    if (parsed.length < 2) {
      setFileError("CSV must contain a header row and at least one expense row.")
      return
    }

    const parsedHeaders = parsed[0]
    const parsedDataRows = parsed.slice(1)
    const detected = detectCsvFormat(parsedHeaders)
    const names = extractCsvParticipantNames(
      parsedDataRows,
      detected.format,
      detected.mapping,
      detected.participantColumns,
    )
    const initialMemberMap = matchCsvNamesToMembers(names, members)

    setFileName(name)
    setFileError(null)
    setHeaders(parsedHeaders)
    setDataRows(parsedDataRows)
    setFormat(detected.format)
    setMapping(detected.mapping)
    setParticipantColumns(detected.participantColumns)
    setShowColumnMapper(detected.format === "generic")
    setMemberMapping(initialMemberMap)
    setDeselectedRows(new Set())
    setSubmitError(null)
    requestIdRef.current = generateRequestId()
    lastPayloadSignatureRef.current = ""
  }

  async function handleFileSelected(file: File | null | undefined) {
    if (!file) return
    setSubmitError(null)
    const sizeErr = validateCsvFileSize(file.size)
    if (sizeErr) {
      setFileError(sizeErr)
      return
    }
    try {
      const text = await file.text()
      handleCsvText(text, file.name)
    } catch {
      setFileError("Could not read the selected file. Please try again.")
    }
  }

  function toggleRowSelection(rowIndex: number) {
    setDeselectedRows((prev) => {
      const next = new Set(prev)
      if (next.has(rowIndex)) next.delete(rowIndex)
      else next.add(rowIndex)
      return next
    })
    setSubmitError(null)
  }

  function deselectInvalidRows() {
    if (!preview) return
    setDeselectedRows((prev) => {
      const next = new Set(prev)
      for (const row of preview.rows) {
        if (row.status === "currency_mismatch" || row.status === "error") {
          next.add(row.rowIndex)
        }
      }
      return next
    })
    setSubmitError(null)
  }

  function handleColumnChange(field: keyof CsvColumnMapping, value: string) {
    const idx = value === "" ? null : Number(value)
    setMapping((prev) => {
      const next = { ...prev, [field]: idx }
      // Refresh auto-matched member names for newly mapped payer/split columns
      const names = extractCsvParticipantNames(dataRows, format, next, participantColumns)
      setMemberMapping((curr) => ({ ...matchCsvNamesToMembers(names, members), ...curr }))
      return next
    })
    setSubmitError(null)
  }

  function handleFormatSwitch(nextFormat: CsvFormat) {
    setFormat(nextFormat)
    if (nextFormat === "generic") {
      setShowColumnMapper(true)
    }
    const names = extractCsvParticipantNames(dataRows, nextFormat, mapping, participantColumns)
    setMemberMapping((curr) => ({ ...matchCsvNamesToMembers(names, members), ...curr }))
    setSubmitError(null)
  }

  async function handleSubmitImport() {
    if (!preview || selectedRows.length === 0 || blockingSelectedRows.length > 0) return

    const expenses = selectedRows
      .map((r) => r.expense)
      .filter((e): e is NonNullable<ImportPreviewRow["expense"]> => e !== null)

    if (expenses.length === 0) return

    const signature = JSON.stringify({ tripId, expenses })
    if (lastPayloadSignatureRef.current !== signature) {
      requestIdRef.current = generateRequestId()
      lastPayloadSignatureRef.current = signature
    }

    setSubmitError(null)
    try {
      const result = await importMutation.mutateAsync({
        tripId,
        requestId: requestIdRef.current,
        expenses,
      })
      const count = result?.importedCount ?? expenses.length
      toast(`Imported ${count} ${count === 1 ? "expense" : "expenses"} successfully.`, "success")
      resetState()
      onClose()
    } catch (err) {
      setSubmitError(parseBatchRpcError(err))
    }
  }

  if (!open) return null

  const canSubmit =
    !!preview &&
    selectedRows.length > 0 &&
    blockingSelectedRows.length === 0 &&
    !importMutation.isPending

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center p-0 sm:p-4 overflow-y-auto"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-md transition-opacity animate-in fade-in duration-200"
        onClick={() => {
          if (!importMutation.isPending) onClose()
        }}
        aria-hidden="true"
      />
      <div
        id="csv-import-dialog"
        className="relative flex w-full flex-col border-t sm:border border-hair bg-surface shadow-2xl max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-3xl max-sm:max-h-[92dvh] sm:max-w-4xl sm:max-h-[90dvh] sm:rounded-2xl sm:my-4 animate-in slide-in-from-bottom duration-250 sm:slide-in-from-bottom-0 sm:fade-in sm:zoom-in-95"
      >
        {/* Mobile Grab Bar */}
        <div className="sm:hidden pt-3 flex justify-center" aria-hidden="true">
          <div className="h-1.5 w-12 rounded-full bg-hair" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between border-b border-hair px-6 py-4 shrink-0">
          <div>
            <h2
              id="csv-import-modal-title"
              className="text-lg font-bold tracking-tight text-ink flex items-center gap-2"
            >
              <FileSpreadsheet size={18} className="text-brand" /> Import CSV or Splitwise
            </h2>
            <p className="text-xs text-ink-soft">
              Upload a Splitwise export, Hissaab CSV, or custom spreadsheet (up to {MAX_IMPORT_ROWS} rows, 2 MB max · {baseCurrency})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importMutation.isPending}
            className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-soft hover:bg-canvas hover:text-ink disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
            aria-label="Close import modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Step 1: Upload Dropzone */}
          {!preview ? (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  void handleFileSelected(e.dataTransfer.files?.[0])
                }}
                className={`rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${
                  dragActive
                    ? "border-brand bg-brand/5"
                    : "border-hair bg-canvas/40 hover:border-brand/50"
                }`}
              >
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                  <Upload size={22} />
                </div>
                <p className="mt-3 text-sm font-bold text-ink">
                  Drop your CSV file here, or choose a file
                </p>
                <p className="mt-1 text-xs text-ink-soft">
                  Supports Splitwise CSV exports, Hissaab CSV exports, and Google Sheets / Excel CSV files.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  aria-label="Upload CSV file"
                  onChange={(e) => void handleFileSelected(e.target.files?.[0])}
                  className="sr-only"
                  id="csv-file-upload"
                />
                <div className="mt-4">
                  <label
                    htmlFor="csv-file-upload"
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white shadow-2xs hover:bg-blue-700 active:scale-[0.98] transition-all cursor-pointer"
                  >
                    <Upload size={15} /> Choose CSV file
                  </label>
                </div>
              </div>

              {fileError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-owe/30 bg-owe-soft px-4 py-3 text-xs font-medium text-owe"
                >
                  <XCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{fileError}</span>
                </div>
              )}

              <div className="rounded-xl border border-hair bg-canvas/50 p-4 text-xs text-ink-soft space-y-1.5">
                <p className="font-bold text-ink flex items-center gap-1.5">
                  <Info size={14} className="text-brand" /> Before you import
                </p>
                <ul className="list-disc pl-5 space-y-1">
                  <li>Expenses must use this trip&apos;s base currency (<span className="font-mono font-bold text-ink">{baseCurrency}</span>). Rows in other currencies are flagged so you can deselect them.</li>
                  <li>Splitwise payment and total summary rows are automatically skipped to avoid double-counting balances.</li>
                  <li>All selected rows are imported atomically — if any row fails validation, nothing is written.</li>
                </ul>
              </div>
            </div>
          ) : (
            <>
              {/* File Info & Format Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hair bg-canvas/50 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <FileSpreadsheet size={16} className="text-brand shrink-0" />
                  <span className="text-xs font-bold text-ink truncate max-w-[220px]">
                    {fileName}
                  </span>
                  <span className="rounded-full border border-brand/20 bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand">
                    {FORMAT_LABELS[format]}
                  </span>
                  {preview.truncatedToLimit && (
                    <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      Showing first {MAX_IMPORT_ROWS} of {preview.totalDataRows} rows
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowColumnMapper((v) => !v)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-hair bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas cursor-pointer"
                  >
                    <SlidersHorizontal size={13} />
                    {showColumnMapper ? "Hide columns" : "Column mapping"}
                  </button>
                  <button
                    type="button"
                    onClick={resetState}
                    className="inline-flex min-h-9 items-center rounded-lg border border-hair bg-surface px-3 text-xs font-semibold text-ink-soft hover:text-ink hover:bg-canvas cursor-pointer"
                  >
                    Change file
                  </button>
                </div>
              </div>

              {/* Optional / Generic Column Mapping Panel */}
              {showColumnMapper && (
                <div className="rounded-xl border border-hair bg-canvas/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft">
                      Column Mapping
                    </h3>
                    {participantColumns.length > 0 && (
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="text-ink-soft">Mode:</span>
                        <button
                          type="button"
                          onClick={() => handleFormatSwitch("splitwise")}
                          className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                            format === "splitwise"
                              ? "bg-brand text-white"
                              : "border border-hair bg-surface text-ink-soft"
                          }`}
                        >
                          Splitwise
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFormatSwitch("generic")}
                          className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                            format !== "splitwise"
                              ? "bg-brand text-white"
                              : "border border-hair bg-surface text-ink-soft"
                          }`}
                        >
                          Custom
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    {(
                      [
                        ["date", "Date *"],
                        ["description", "Description *"],
                        ["amount", "Amount *"],
                        ["category", "Category"],
                        ["currency", "Currency"],
                        ...(format === "splitwise"
                          ? []
                          : ([
                              ["paidBy", "Paid By"],
                              ["splitBetween", "Split Between"],
                              ["notes", "Notes"],
                            ] as const)),
                      ] as Array<[keyof CsvColumnMapping, string]>
                    ).map(([field, label]) => (
                      <label key={field} className="block space-y-1">
                        <span className="font-semibold text-ink-soft">{label}</span>
                        <select
                          aria-label={`Map ${label.replace(" *", "")} column`}
                          value={mapping[field] ?? ""}
                          onChange={(e) => handleColumnChange(field, e.target.value)}
                          className="w-full rounded-lg border border-hair bg-surface px-2.5 py-2 text-xs font-medium text-ink outline-none focus:border-brand"
                        >
                          <option value="">— Not mapped —</option>
                          {headers.map((h, idx) => (
                            <option key={`${idx}-${h}`} value={idx}>
                              {h || `Column ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}

                    {format !== "splitwise" && mapping.paidBy === null && (
                      <label className="block space-y-1">
                        <span className="font-semibold text-ink-soft">Default Payer</span>
                        <select
                          aria-label="Default payer"
                          value={defaultPayerId}
                          onChange={(e) => setDefaultPayerId(e.target.value)}
                          className="w-full rounded-lg border border-hair bg-surface px-2.5 py-2 text-xs font-medium text-ink outline-none focus:border-brand"
                        >
                          {members.map((m) => (
                            <option key={m.user_id} value={m.user_id}>
                              {m.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              )}

              {/* Step 2: Member Mapping */}
              {csvParticipantNames.length > 0 && (
                <div className="rounded-xl border border-hair bg-canvas/30 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-ink-soft flex items-center gap-1.5">
                      <Users size={14} className="text-brand" /> Member Mapping
                    </h3>
                    {unmappedParticipantNames.length > 0 ? (
                      <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                        {unmappedParticipantNames.length} unmapped{" "}
                        {unmappedParticipantNames.length === 1 ? "name" : "names"}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        All participants mapped
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {csvParticipantNames.map((csvName) => {
                      const assigned = memberMapping[csvName] ?? ""
                      const isUnmapped = !assigned
                      return (
                        <label
                          key={csvName}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                            isUnmapped
                              ? "border-amber-500/40 bg-amber-500/5"
                              : "border-hair bg-surface"
                          }`}
                        >
                          <span className="font-semibold text-ink truncate" title={csvName}>
                            {csvName}
                          </span>
                          <select
                            aria-label={`Map member ${csvName}`}
                            value={assigned}
                            onChange={(e) => {
                              const val = e.target.value
                              setMemberMapping((prev) => ({ ...prev, [csvName]: val }))
                              setSubmitError(null)
                            }}
                            className="max-w-[160px] rounded-md border border-hair bg-surface px-2 py-1 text-xs font-medium text-ink outline-none focus:border-brand"
                          >
                            <option value="">Unmapped…</option>
                            {members.map((m) => (
                              <option key={m.user_id} value={m.user_id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Summary & Inline Blocking Guidance */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 font-bold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 size={13} /> {preview.summary.valid} valid
                  </span>
                  {preview.summary.skipped > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-hair bg-canvas px-2.5 py-1 font-semibold text-ink-soft">
                      {preview.summary.skipped} skipped
                    </span>
                  )}
                  {preview.summary.currencyMismatch > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-bold text-amber-700 dark:text-amber-300">
                      <AlertTriangle size={13} /> {preview.summary.currencyMismatch} currency mismatch
                    </span>
                  )}
                  {preview.summary.error > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-owe/30 bg-owe-soft px-2.5 py-1 font-bold text-owe">
                      <XCircle size={13} /> {preview.summary.error} error
                    </span>
                  )}
                </div>

                {blockingSelectedRows.length > 0 && (
                  <button
                    type="button"
                    onClick={deselectInvalidRows}
                    className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1 font-bold text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    Deselect {blockingSelectedRows.length} invalid{" "}
                    {blockingSelectedRows.length === 1 ? "row" : "rows"}
                  </button>
                )}
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-owe/30 bg-owe-soft px-4 py-3 text-xs font-medium text-owe"
                >
                  <XCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{submitError.message}</span>
                </div>
              )}

              {/* Step 3: Interactive Preview Table */}
              <div className="overflow-x-auto rounded-xl border border-hair bg-surface">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-hair bg-canvas/60 text-[11px] font-bold uppercase tracking-wider text-ink-soft">
                    <tr>
                      <th className="px-3 py-2.5 w-10">Use</th>
                      <th className="px-3 py-2.5 w-10">#</th>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Description</th>
                      <th className="px-3 py-2.5">Category</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5">Paid / Split</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hair">
                    {preview.rows.map((row) => {
                      const isSkipped = row.status === "skipped"
                      const isSelected = !isSkipped && !deselectedRows.has(row.rowIndex)
                      const isServerFlagged = submitError?.rowIndex === row.rowIndex

                      return (
                        <tr
                          key={row.rowIndex}
                          className={`${
                            isServerFlagged
                              ? "bg-owe-soft/60"
                              : isSkipped || !isSelected
                              ? "opacity-55 bg-canvas/30"
                              : row.status === "error"
                              ? "bg-owe-soft/20"
                              : row.status === "currency_mismatch"
                              ? "bg-amber-500/5"
                              : ""
                          }`}
                        >
                          <td className="px-3 py-2.5 align-top">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={isSkipped}
                              onChange={() => toggleRowSelection(row.rowIndex)}
                              aria-label={`Include row ${row.rowIndex}`}
                              className="rounded border-hair cursor-pointer disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-3 py-2.5 align-top font-mono text-ink-faint">
                            {row.rowIndex}
                          </td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap font-mono text-ink">
                            {row.date || "—"}
                          </td>
                          <td className="px-3 py-2.5 align-top max-w-[260px]">
                            <p className="font-semibold text-ink truncate" title={row.description}>
                              {row.description || "—"}
                            </p>
                            {row.issues.length > 0 && (
                              <p
                                className={`mt-1 text-[11px] leading-snug ${
                                  row.status === "skipped"
                                    ? "text-ink-soft"
                                    : row.status === "currency_mismatch"
                                    ? "text-amber-700 dark:text-amber-300"
                                    : "text-owe"
                                }`}
                              >
                                {row.issues.join(" ")}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap text-ink-soft">
                            {CATEGORY_LABELS[row.category] ?? row.category}
                          </td>
                          <td className="px-3 py-2.5 align-top text-right whitespace-nowrap font-mono font-bold text-ink tnum">
                            {row.amountMinor !== null
                              ? formatMinor(row.amountMinor, row.currency.length === 3 ? row.currency : baseCurrency)
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap text-ink-soft">
                            <span className="font-medium text-ink">{row.payerSummary}</span>
                            {row.splitSummary !== "—" && (
                              <span className="text-ink-faint"> · {row.splitSummary}</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 align-top whitespace-nowrap">
                            {row.status === "valid" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                                Valid
                              </span>
                            )}
                            {row.status === "skipped" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-canvas px-2 py-0.5 text-[10px] font-bold text-ink-soft border border-hair">
                                Skipped
                              </span>
                            )}
                            {row.status === "currency_mismatch" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                Currency mismatch
                              </span>
                            )}
                            {row.status === "error" && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-owe-soft px-2 py-0.5 text-[10px] font-bold text-owe">
                                Error
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hair px-6 py-4 shrink-0 bg-surface rounded-b-2xl">
          <div className="text-xs text-ink-soft">
            {preview ? (
              blockingSelectedRows.length > 0 ? (
                <span className="font-semibold text-amber-700 dark:text-amber-300">
                  Resolve or deselect {blockingSelectedRows.length} flagged{" "}
                  {blockingSelectedRows.length === 1 ? "row" : "rows"} to import.
                </span>
              ) : (
                <span>
                  Ready to import{" "}
                  <strong className="text-ink">{selectedRows.length}</strong>{" "}
                  {selectedRows.length === 1 ? "expense" : "expenses"} · Total{" "}
                  <strong className="font-mono text-ink tnum">
                    {formatMinor(selectedTotalMinor, baseCurrency)}
                  </strong>
                </span>
              )
            ) : (
              <span>No file loaded yet</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={importMutation.isPending}
              className="min-h-11 rounded-xl border border-hair px-4 text-xs font-semibold text-ink hover:bg-canvas disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
            >
              Cancel
            </button>
            {preview && (
              <button
                type="button"
                onClick={() => void handleSubmitImport()}
                disabled={!canSubmit}
                aria-busy={importMutation.isPending}
                className="min-h-11 rounded-xl bg-brand px-5 text-xs font-bold text-white shadow-sm hover:bg-blue-700 disabled:opacity-50 active:scale-[0.98] transition-all cursor-pointer"
              >
                {importMutation.isPending
                  ? "Importing…"
                  : `Import ${selectedRows.length} ${selectedRows.length === 1 ? "expense" : "expenses"}`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default CsvImportModal
