"use client";

import { useEffect } from "react";

let lockCount = 0;
let savedScrollY = 0;
let savedBody = {
  overflow: "",
  position: "",
  top: "",
  left: "",
  right: "",
  width: "",
  touchAction: "",
  paddingRight: "",
};
let savedHtmlOverflow = "";

function lock() {
  lockCount += 1;
  if (lockCount !== 1) return;
  const body = document.body;
  const html = document.documentElement;
  savedScrollY = window.scrollY;
  savedHtmlOverflow = html.style.overflow;
  savedBody = {
    overflow: body.style.overflow,
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
    touchAction: body.style.touchAction,
    paddingRight: body.style.paddingRight,
  };
  const scrollbar = window.innerWidth - html.clientWidth;
  html.style.overflow = "hidden";
  body.style.overflow = "hidden";
  body.style.position = "fixed";
  body.style.top = `-${savedScrollY}px`;
  body.style.left = "0";
  body.style.right = "0";
  body.style.width = "100%";
  body.style.touchAction = "none";
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
}

function unlock() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount !== 0) return;
  const body = document.body;
  const html = document.documentElement;
  html.style.overflow = savedHtmlOverflow;
  body.style.overflow = savedBody.overflow;
  body.style.position = savedBody.position;
  body.style.top = savedBody.top;
  body.style.left = savedBody.left;
  body.style.right = savedBody.right;
  body.style.width = savedBody.width;
  body.style.touchAction = savedBody.touchAction;
  body.style.paddingRight = savedBody.paddingRight;
  window.scrollTo(0, savedScrollY);
}

export function useBodyScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    lock();
    return () => unlock();
  }, [active]);
}

let modalLayerCount = 0;

export function useModalLayer(active: boolean) {
  useEffect(() => {
    if (!active) return;
    modalLayerCount += 1;
    document.body.setAttribute("data-modal-open", "");
    return () => {
      modalLayerCount = Math.max(0, modalLayerCount - 1);
      if (modalLayerCount === 0) document.body.removeAttribute("data-modal-open");
    };
  }, [active]);
}
