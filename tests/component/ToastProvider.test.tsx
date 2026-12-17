import { describe, it, expect, vi, afterEach } from "vitest"
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react"
import { useState } from "react"
import { ToastProvider, useToast } from "@/components/feedback/ToastProvider"

function Trigger({
  message = "Payment recorded",
  onUndo,
  onAfterTrigger,
}: {
  message?: string
  onUndo: () => void | Promise<void>
  onAfterTrigger?: () => void
}) {
  const { toast } = useToast()
  return (
    <button
      type="button"
      onClick={() => {
        toast(message, "success", { action: { label: "Undo", onClick: onUndo } })
        onAfterTrigger?.()
      }}
    >
      Trigger
    </button>
  )
}

describe("ToastProvider undoable actions", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it("keeps undoable toasts visible for 8 seconds before auto-dismissing", () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Trigger onUndo={vi.fn()} />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Trigger" }))
    expect(screen.getByText("Payment recorded")).toBeInTheDocument()
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText("Payment recorded")).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(3100)
    })
    expect(screen.queryByText("Payment recorded")).not.toBeInTheDocument()
  })

  it("guards against double clicks while async undo handler is in flight", async () => {
    let resolveUndo!: () => void
    const onUndo = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveUndo = resolve
        })
    )

    render(
      <ToastProvider>
        <Trigger onUndo={onUndo} />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Trigger" }))
    const undoBtn = screen.getByRole("button", { name: "Undo" })
    fireEvent.click(undoBtn)
    fireEvent.click(undoBtn)

    expect(onUndo).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("button", { name: "Working…" })).toBeDisabled()

    await act(async () => {
      resolveUndo()
    })

    await waitFor(() => {
      expect(screen.queryByText("Payment recorded")).not.toBeInTheDocument()
    })
  })

  it("maps async undo errors via toUserMessage and shows an error toast", async () => {
    const onUndo = vi.fn().mockRejectedValue(new Error("TRIP_NOT_ACTIVE"))

    render(
      <ToastProvider>
        <Trigger onUndo={onUndo} />
      </ToastProvider>
    )

    fireEvent.click(screen.getByRole("button", { name: "Trigger" }))
    fireEvent.click(screen.getByRole("button", { name: "Undo" }))

    expect(
      await screen.findByText("This trip isn't active — that change isn't allowed right now.")
    ).toBeInTheDocument()
  })

  it("stays safe when clicked after the originating component unmounts", async () => {
    const onUndo = vi.fn().mockResolvedValue(undefined)

    function Wrapper() {
      const [mounted, setMounted] = useState(true)
      return (
        <ToastProvider>
          {mounted ? (
            <Trigger onUndo={onUndo} onAfterTrigger={() => setMounted(false)} />
          ) : (
            <div>Navigated away</div>
          )}
        </ToastProvider>
      )
    }

    render(<Wrapper />)
    fireEvent.click(screen.getByRole("button", { name: "Trigger" }))
    expect(screen.getByText("Navigated away")).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Undo" }))
    await waitFor(() => expect(onUndo).toHaveBeenCalledTimes(1))
  })
})
