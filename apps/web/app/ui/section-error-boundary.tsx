"use client";

import React, { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackMessage?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class SectionErrorBoundary extends Component<Props, State> {
  override state: State = {
    hasError: false,
    errorMessage: "",
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected error occurred",
    };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("SectionErrorBoundary caught error:", error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <section className="surface p-5 border border-red-200 bg-red-50/50 rounded-2xl" role="alert">
          <h3 className="text-sm font-bold text-red-800">
            {this.props.fallbackTitle || "Không thể tải khu vực này"}
          </h3>
          <p className="mt-1 text-xs text-red-700">
            {this.props.fallbackMessage || "Đã xảy ra lỗi khi hiển thị. Bạn vui lòng thử lại."}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            className="mt-3 secondary text-xs font-semibold"
          >
            Thử lại
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}
