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

function syncClamp(
  el: HTMLInputElement | HTMLTextAreaElement,
  maxLength: number,
  onValueChange: (val: string) => void
) {
  if (el.value.length > maxLength) {
    const pos = el.selectionStart ?? maxLength;
    el.value = el.value.slice(0, maxLength);
    const nextPos = Math.min(pos, maxLength);
    el.setSelectionRange(nextPos, nextPos);
  }
  onValueChange(el.value);
}

/**
 * Uncontrolled IME-safe character-limited <input>.
 * Prevents typing beyond maxLength without resetting Thai/mobile IME composition.
 */
export function LimitedInput({
  maxLength,
  defaultValue = "",
  onValueChange,
  ...rest
}: LimitedInputProps) {
  const [initialValue] = useState(() => defaultValue.slice(0, maxLength));
  const isComposing = useRef(false);

  return (
    <input
      {...rest}
      maxLength={maxLength}
      defaultValue={initialValue}
      onCompositionStart={() => {
        isComposing.current = true;
      }}
      onCompositionEnd={(e) => {
        isComposing.current = false;
        syncClamp(e.currentTarget, maxLength, onValueChange);
      }}
      onBeforeInput={(e) => {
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
      }}
      onInput={(e) => {
        const el = e.currentTarget;
        if (isComposing.current) {
          onValueChange(el.value.slice(0, maxLength));
          return;
        }
        syncClamp(el, maxLength, onValueChange);
      }}
      onBlur={(e) => {
        isComposing.current = false;
        syncClamp(e.currentTarget, maxLength, onValueChange);
      }}
    />
  );
}

/**
 * Uncontrolled IME-safe character-limited <textarea>.
 * Prevents typing beyond maxLength without resetting Thai/mobile IME composition.
 */
export function LimitedTextarea({
  maxLength,
  defaultValue = "",
  onValueChange,
  ...rest
}: LimitedTextareaProps) {
  const [initialValue] = useState(() => defaultValue.slice(0, maxLength));
  const isComposing = useRef(false);

  return (
    <textarea
      {...rest}
      maxLength={maxLength}
      defaultValue={initialValue}
      onCompositionStart={() => {
        isComposing.current = true;
      }}
      onCompositionEnd={(e) => {
        isComposing.current = false;
        syncClamp(e.currentTarget, maxLength, onValueChange);
      }}
      onBeforeInput={(e) => {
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
      }}
      onInput={(e) => {
        const el = e.currentTarget;
        if (isComposing.current) {
          onValueChange(el.value.slice(0, maxLength));
          return;
        }
        syncClamp(el, maxLength, onValueChange);
      }}
      onBlur={(e) => {
        isComposing.current = false;
        syncClamp(e.currentTarget, maxLength, onValueChange);
      }}
    />
  );
}
