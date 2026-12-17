"use client";

import { useRef, useState } from "react";

interface LimitedInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "value" | "onChange" | "maxLength"
  > {
  maxLength: number;
  defaultValue?: string;
  onValueChange: (val: string) => void;
}

interface LimitedTextareaProps
  extends Omit<
    React.TextareaHTMLAttributes<HTMLTextAreaElement>,
    "value" | "onChange" | "maxLength"
  > {
  maxLength: number;
  defaultValue?: string;
  onValueChange: (val: string) => void;
}

function isAndroidDevice(): boolean {
  return (
    typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent)
  );
}

function useLimitedFieldHandlers(
  maxLength: number,
  defaultValue: string,
  onValueChange: (val: string) => void
) {
  const [initialValue] = useState(() => defaultValue.slice(0, maxLength));
  const isComposing = useRef(false);
  const isClamping = useRef(false);

  const clampElement = (el: HTMLInputElement | HTMLTextAreaElement) => {
    if (isClamping.current) return;
    if (el.value.length <= maxLength) {
      onValueChange(el.value);
      return;
    }

    isClamping.current = true;
    try {
      const prevCursor = el.selectionStart ?? maxLength;
      const clamped = el.value.slice(0, maxLength);

      // On Android IME (Gboard/Samsung), mutating value while composition is open
      // can wipe the entire composed Thai buffer. Blurring first commits cleanly.
      if (isComposing.current && isAndroidDevice()) {
        isComposing.current = false;
        el.blur();
        el.value = clamped;
        el.focus();
      } else {
        el.value = clamped;
      }

      const nextCursor = Math.min(prevCursor, clamped.length);
      try {
        el.setSelectionRange(nextCursor, nextCursor);
      } catch {
        // ignore if element cannot set selection range
      }
      onValueChange(clamped);
    } finally {
      isClamping.current = false;
    }
  };

  return {
    initialValue,
    onCompositionStart: () => {
      if (isClamping.current) return;
      isComposing.current = true;
    },
    onCompositionEnd: (
      e: React.CompositionEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      isComposing.current = false;
      clampElement(e.currentTarget);
    },
    onBeforeInput: (
      e: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>
    ) => {
      const el = e.currentTarget;
      const inputType = (e.nativeEvent as InputEvent).inputType || "";
      const selectedLen = (el.selectionEnd ?? 0) - (el.selectionStart ?? 0);
      if (
        !isComposing.current &&
        inputType.startsWith("insert") &&
        el.value.length - selectedLen >= maxLength
      ) {
        e.preventDefault();
      }
    },
    onInput: (e: React.FormEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      const el = e.currentTarget;
      if (el.value.length > maxLength) {
        clampElement(el);
        return;
      }
      onValueChange(el.value);
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      isComposing.current = false;
      clampElement(e.currentTarget);
    },
  };
}

/**
 * IME-safe character-limited <input> that strictly enforces maxLength for both
 * Thai and English without wiping existing text during mobile IME composition.
 */
export function LimitedInput({
  maxLength,
  defaultValue = "",
  onValueChange,
  ...rest
}: LimitedInputProps) {
  const { initialValue, ...handlers } = useLimitedFieldHandlers(
    maxLength,
    defaultValue,
    onValueChange
  );

  return (
    <input
      {...rest}
      {...handlers}
      maxLength={maxLength}
      defaultValue={initialValue}
    />
  );
}

/**
 * IME-safe character-limited <textarea> that strictly enforces maxLength for both
 * Thai and English without wiping existing text during mobile IME composition.
 */
export function LimitedTextarea({
  maxLength,
  defaultValue = "",
  onValueChange,
  ...rest
}: LimitedTextareaProps) {
  const { initialValue, ...handlers } = useLimitedFieldHandlers(
    maxLength,
    defaultValue,
    onValueChange
  );

  return (
    <textarea
      {...rest}
      {...handlers}
      maxLength={maxLength}
      defaultValue={initialValue}
    />
  );
}
