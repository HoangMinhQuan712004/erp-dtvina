import { useTranslation } from '@nocobase/i18n/client';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { addressList, isAddress } from './send-helpers.js';

/**
 * "Tới": each address a tag with an ×. Enter, a comma, a space, leaving the field and a paste of several all make tags; one
 * that is not an address is red and keeps the letter from leaving. `onTyping` hands up what is still being typed, so
 * Ctrl Enter and the dirty check count it.
 */
export function AddressField({
  addresses,
  typed,
  onChange,
  onTyping,
  placeholder,
  focus,
  children,
}: {
  readonly addresses: readonly string[];
  readonly typed: string;
  readonly onChange: (next: string[]) => void;
  readonly onTyping: (text: string) => void;
  readonly placeholder: string;
  /** Put the cursor here on opening: there is no address yet. */
  readonly focus: boolean;
  /** What stands at the end of the line ("Lưu cho khách"). */
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // After the dialog has taken its own first focus.
    if (!focus) return undefined;
    const timer = window.setTimeout(() => input.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  }, [focus]);
  const commit = (text: string): void => {
    if (text.trim()) onChange(addressList(...addresses, text));
    onTyping('');
  };
  return (
    <div className='flex min-h-[42px] shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-b px-3.5 py-1 pointer-coarse:min-h-[52px]'>
      <label htmlFor='quotation-send-to' className='w-[54px] shrink-0 text-13 text-muted-foreground'>
        {t('sales.screens.quotation.send.to')}
      </label>
      {/* A click in the empty part of the line puts the cursor there; the field itself is the keyboard's way in. */}
      <div
        className='flex min-w-0 flex-1 cursor-text flex-wrap items-center gap-1.5'
        onClick={(event) => {
          if (event.target === event.currentTarget) input.current?.focus();
        }}
      >
        {addresses.map((address) => {
          const valid = isAddress(address);
          return (
            <span
              key={address}
              data-slot='send-address'
              data-invalid={valid ? undefined : ''}
              className={cn(
                'flex min-h-[26px] max-w-full items-center gap-1 rounded-md pl-2 text-13 font-medium pointer-coarse:min-h-11 pointer-coarse:gap-0',
                valid
                  ? 'bg-muted'
                  : 'border border-destructive/40 bg-destructive/10 text-destructive',
              )}
            >
              <span className='min-w-0 break-all'>{address}</span>
              <button
                type='button'
                aria-label={t('sales.screens.quotation.send.remove', { email: address })}
                className='flex size-[26px] shrink-0 cursor-pointer items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:w-9'
                onClick={() => {
                  onChange(addresses.filter((one) => one !== address));
                  input.current?.focus();
                }}
              >
                <X aria-hidden className='size-3' />
              </button>
            </span>
          );
        })}
        <input
          ref={input}
          id='quotation-send-to'
          type='text'
          inputMode='email'
          autoComplete='off'
          autoCapitalize='none'
          spellCheck={false}
          maxLength={600}
          value={typed}
          placeholder={addresses.length ? '' : placeholder}
          // With tags and nothing being typed it takes no line of its own until it has the cursor.
          className={cn(
            'min-h-7 min-w-24 flex-1 bg-transparent outline-none placeholder:text-muted-foreground pointer-coarse:min-h-11',
            addresses.length > 0 && !typed && '[&:not(:focus)]:sr-only',
          )}
          onChange={(event) => {
            const text = event.target.value;
            if (/[,;\s]/u.test(text)) commit(text);
            else onTyping(text);
          }}
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text');
            if (!/[,;\s]/u.test(pasted.trim())) return;
            event.preventDefault();
            commit(`${typed} ${pasted}`);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter' && !event.ctrlKey && !event.metaKey) {
              event.preventDefault();
              commit(typed);
            } else if (event.key === 'Backspace' && !typed && addresses.length) {
              onChange(addresses.slice(0, -1));
            }
          }}
          onBlur={() => commit(typed)}
        />
      </div>
      {children}
    </div>
  );
}
