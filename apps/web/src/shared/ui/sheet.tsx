import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { cn } from 'cn'
import { XIcon } from 'lucide-react'

// Panneau qui glisse depuis un bord (gauche : menu sur téléphone ; droite : formulaire), construit sur
// le Dialog de Base UI : focus gardé dans le panneau, Échap pour fermer, fond assombri.

function Sheet(props: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetTitle(props: DialogPrimitive.Title.Props) {
  return <DialogPrimitive.Title data-slot="sheet-title" {...props} />
}

function SheetContent({
  className,
  children,
  libelleFermer,
  cote = 'gauche',
  ...props
}: DialogPrimitive.Popup.Props & { libelleFermer: string; cote?: 'gauche' | 'droite' }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/40 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 motion-reduce:animate-none" />
      <DialogPrimitive.Popup
        data-slot="sheet-content"
        className={cn(
          'fixed inset-y-0 z-50 flex w-72 max-w-[85vw] flex-col shadow-xl outline-none data-open:animate-in data-closed:animate-out motion-reduce:animate-none',
          cote === 'gauche'
            ? 'left-0 data-open:slide-in-from-left data-closed:slide-out-to-left'
            : 'right-0 data-open:slide-in-from-right data-closed:slide-out-to-right',
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          aria-label={libelleFermer}
          className="absolute top-3 right-3 rounded-md p-1.5 opacity-80 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <XIcon aria-hidden="true" className="size-5" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  )
}

export { Sheet, SheetContent, SheetTitle, SheetTrigger }
