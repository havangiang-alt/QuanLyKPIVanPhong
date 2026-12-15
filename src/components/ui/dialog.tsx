"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { XIcon } from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"

function Dialog({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * Kéo cửa sổ bằng thanh tiêu đề. Vị trí luôn được giữ trọn trong màn hình,
 * kể cả khi nội dung dài thêm hoặc trình duyệt đổi kích thước, nên hàng nút không bị che.
 */
function useDrag() {
  const node = React.useRef<HTMLDivElement | null>(null)
  const pos = React.useRef({ x: 0, y: 0 })

  const move = React.useCallback((x: number, y: number) => {
    const el = node.current
    if (!el) return
    // offsetWidth/Height không bị ảnh hưởng bởi hiệu ứng phóng to khi mở
    const maxX = Math.max(0, (window.innerWidth - el.offsetWidth) / 2 - 8)
    const maxY = Math.max(0, (window.innerHeight - el.offsetHeight) / 2 - 8)
    pos.current = {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    }
    el.style.translate = `calc(-50% + ${pos.current.x}px) calc(-50% + ${pos.current.y}px)`
  }, [])

  const ref = React.useCallback(
    (el: HTMLDivElement | null) => {
      node.current = el
      if (!el) return
      pos.current = { x: 0, y: 0 }
      const keep = () => move(pos.current.x, pos.current.y)
      const watch = new ResizeObserver(keep)
      watch.observe(el)
      window.addEventListener("resize", keep)
      return () => {
        watch.disconnect()
        window.removeEventListener("resize", keep)
        node.current = null
      }
    },
    [move]
  )

  const onPointerDown = (e: React.PointerEvent) => {
    const el = e.target as HTMLElement
    const header = el.closest<HTMLElement>("[data-slot=dialog-header]")
    if (!header || e.button !== 0 || el.closest("a,button,input,select,textarea")) return
    e.preventDefault()
    const from = { x: e.clientX - pos.current.x, y: e.clientY - pos.current.y }
    const drag = (m: PointerEvent) => move(m.clientX - from.x, m.clientY - from.y)
    const stop = () => {
      header.removeEventListener("pointermove", drag)
      header.removeEventListener("pointerup", stop)
      header.removeEventListener("pointercancel", stop)
    }
    header.setPointerCapture(e.pointerId)
    header.addEventListener("pointermove", drag)
    header.addEventListener("pointerup", stop)
    header.addEventListener("pointercancel", stop)
  }
  return { ref, onPointerDown }
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & {
  showCloseButton?: boolean
}) {
  const drag = useDrag()
  return (
    <DialogPortal data-slot="dialog-portal">
      <DialogOverlay />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          "fixed top-[50%] left-[50%] z-50 flex max-h-[calc(100dvh-1rem)] w-full max-w-[calc(100%-1rem)] translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-lg border bg-card shadow-lg transition-none duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 sm:max-w-lg",
          className
        )}
        {...props}
        {...drag}
      >
        {/* Chỉ phần này cuộn; tiêu đề và hàng nút dính ở hai đầu */}
        <div
          data-slot="dialog-scroll"
          className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pb-5 *:shrink-0 has-data-[slot=dialog-footer]:pb-0 sm:px-6"
        >
          {children}
        </div>
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="absolute top-2.5 right-2.5 z-20 grid size-9 place-items-center rounded-md opacity-70 transition-opacity hover:bg-muted hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0"
          >
            <XIcon />
            <span className="sr-only">Đóng</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn(
        "sticky top-0 z-10 -mx-5 flex cursor-move touch-none flex-col gap-2 border-b bg-card py-4 pr-14 pl-5 select-none sm:-mx-6 sm:pl-6",
        className
      )}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "sticky bottom-0 z-10 -mx-5 flex flex-wrap justify-end gap-2 border-t bg-card px-5 py-3 sm:-mx-6 sm:px-6",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close asChild>
          <Button variant="outline">Đóng</Button>
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
