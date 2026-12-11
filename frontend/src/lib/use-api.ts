"use client";

import { useCallback, useEffect, useState } from "react";

import { toErrorMessage } from "./api";

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

export interface UseApiResult<T> extends AsyncState<T> {
  reload: () => void;
}

export function useApi<T>(load: () => Promise<T>): UseApiResult<T> {
  const [state, setState] = useState<AsyncState<T>>({
    data: null,
    loading: true,
    error: null,
  });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;

    load()
      .then((data) => {
        if (active) {
          setState({ data, loading: false, error: null });
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setState({ data: null, loading: false, error: toErrorMessage(error) });
        }
      });

    return () => {
      active = false;
    };
  }, [load, nonce]);

  const reload = useCallback(() => {
    setState((previous) => ({ data: previous.data, loading: true, error: null }));
    setNonce((value) => value + 1);
  }, []);

  return { ...state, reload };
}
