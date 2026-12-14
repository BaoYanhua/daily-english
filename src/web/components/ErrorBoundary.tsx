import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";

/**
 * 错误边界。
 *
 * 之前任何一个页面抛异常，整个应用会白屏，孩子只能看到空白。
 * 包一层之后至少能显示「这个页面出错了」+ 重试按钮，其他菜单还能用。
 */
interface Props {
  children: ReactNode;
  /** 出错时的返回目标（一般是回今日任务） */
  onReset?: () => void;
}

interface State {
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // 打印到控制台，方便排查；用户看不到但开发者能拿到
    console.error("页面出错:", error, info.componentStack);
  }

  reset = (): void => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="error-page">
          <div className="error-emoji">😵</div>
          <h2>这个页面出了点问题</h2>
          <p className="saved-hint">数据没有丢，换个页面或者点下面重试就行。</p>
          <pre className="error-detail">{String(this.state.error.message || this.state.error)}</pre>
          <div className="row">
            <button className="btn primary" onClick={this.reset}>
              重试
            </button>
            <button className="btn" onClick={() => window.location.reload()}>
              刷新页面
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
