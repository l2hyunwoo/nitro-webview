import React, { forwardRef, useMemo } from 'react'
import { Platform, type HostInstance, type ViewProps } from 'react-native'
import {
  NitroWebViewComponent,
  type NitroWebViewProps as NativeNitroWebViewProps,
  type NitroWebViewRef,
} from './specs/NitroWebView.nitro'
import type { OnShouldStartLoadWithRequest } from './originWhitelist'
import { createShouldStartLoadBridge } from './shouldStartLoadBridge'
import { patchAndroidPostMessage } from './bridgeScript'

/** WebView props. Event handlers are plain functions. */
export interface NitroWebViewProps extends Omit<
  NativeNitroWebViewProps,
  keyof ViewProps | 'onShouldStartLoadWithRequest'
> {
  onShouldStartLoadWithRequest?: OnShouldStartLoadWithRequest
}

/** Imperative methods and Nitro lifecycle API; set view props through React. */
export type NitroWebViewType = Readonly<
  Omit<NitroWebViewRef, keyof NativeNitroWebViewProps>
>

/**
 * Returns its argument. Nitro Modules 1.0 passes functions to native views
 * directly, so wrapping a handler is no longer needed.
 * @deprecated Pass the function itself.
 */
export function callback<T>(value: T): T {
  return value
}

type ComponentProps = NitroWebViewProps &
  ViewProps & {
    hybridRef?: (ref: NitroWebViewType) => void
  }

// Explicit type: RN 0.88's inferred ref type points at a private module and breaks declaration emit.
/** React component for the Nitro-backed WebView. */
export const NitroWebView: React.ForwardRefExoticComponent<
  React.PropsWithoutRef<ComponentProps> & React.RefAttributes<HostInstance>
  // eslint-disable-next-line @typescript-eslint/no-shadow -- keeps the DevTools name
> = forwardRef<HostInstance, ComponentProps>(function NitroWebView(
  { onShouldStartLoadWithRequest, hybridRef, ...props },
  ref
) {
  const nativeHybridRef = useMemo(
    () =>
      hybridRef === undefined || Platform.OS !== 'android'
        ? hybridRef
        : (value: NitroWebViewRef) => {
            patchAndroidPostMessage(value)
            hybridRef(value)
          },
    [hybridRef]
  )
  const nativeShouldStart = useMemo(
    () =>
      onShouldStartLoadWithRequest &&
      createShouldStartLoadBridge(onShouldStartLoadWithRequest),
    [onShouldStartLoadWithRequest]
  )
  return (
    <NitroWebViewComponent
      {...props}
      ref={ref}
      hybridRef={nativeHybridRef}
      onShouldStartLoadWithRequest={nativeShouldStart}
    />
  )
})
