import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import { type PropsWithChildren } from 'react';

/**
 * Web root HTML layout for peryfi.ai.
 * Configures favicon, touch icons, manifest, and viewport meta.
 *
 * SDK 58: the server document injects the hydration bundles through `bodyNodes` and metadata
 * through `headNodes`. Omitting either renders script-less HTML — the app shell paints but
 * never becomes interactive (no console or Metro errors to hint at the cause).
 */
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="en" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, shrink-to-fit=no" />
        <title>peryfi.ai: Budget & Expense Tracker</title>
        <meta name="description" content="Track expenses, manage budgets, monitor savings goals and understand your money." />
        <meta property="og:title" content="peryfi.ai: Budget & Expense Tracker" />
        <meta property="og:description" content="Track expenses, manage budgets, monitor savings goals and understand your money." />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon.png?v=4" />
        <link rel="icon" href="/favicon.ico?v=4" sizes="any" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=4" />
        <link rel="manifest" href="/site.webmanifest" />
        <meta name="apple-mobile-web-app-title" content="peryfi.ai" />
        <meta name="theme-color" content="#14291C" />
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
