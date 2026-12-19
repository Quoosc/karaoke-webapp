import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { useAuth } from '../auth/use-auth';
import { landingPath } from '../auth/route-policy';
import { problemMessage } from '../lib/api';
import { Button, Field } from '../components/ui';
import { CounterIcon } from '../components/counter-icon';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Nhập tên đăng nhập'),
  password: z.string().min(1, 'Nhập mật khẩu'),
});

type LoginInput = z.infer<typeof loginSchema>;

export function LoginPage() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const rememberedUsername = (() => {
    try {
      return window.localStorage.getItem('karaoke.counter.rememberedUsername') ?? '';
    } catch {
      return '';
    }
  })();
  const [rememberUsername, setRememberUsername] = useState(Boolean(rememberedUsername));
  const [showPassword, setShowPassword] = useState(false);
  const [sessionNotice] = useState(() => {
    try {
      const notice = window.sessionStorage.getItem('karaoke:auth-notice') ?? '';
      window.sessionStorage.removeItem('karaoke:auth-notice');
      return notice;
    } catch {
      return '';
    }
  });
  const form = useForm<LoginInput>({
    defaultValues: {
      username: rememberedUsername,
      password: '',
    },
  });

  if (auth.session) {
    return <Navigate to={landingPath(auth.session)} replace />;
  }

  const submit = form.handleSubmit(async (rawValues) => {
    const parsed = loginSchema.safeParse(rawValues);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'username' || field === 'password')
          form.setError(field, { message: issue.message });
      }
      return;
    }
    try {
      const session = await auth.login(parsed.data);
      try {
        if (rememberUsername)
          window.localStorage.setItem('karaoke.counter.rememberedUsername', parsed.data.username);
        else window.localStorage.removeItem('karaoke.counter.rememberedUsername');
      } catch {
        // Storage can be unavailable in private or restricted browser contexts.
      }
      const requestedPath = (location.state as { from?: unknown } | null)?.from;
      navigate(
        typeof requestedPath === 'string' &&
          requestedPath.startsWith('/') &&
          requestedPath !== '/login'
          ? requestedPath
          : landingPath(session),
        { replace: true },
      );
    } catch (error) {
      form.setError('root', { message: problemMessage(error) });
    }
  });

  return (
    <main className="login-page">
      <section className="login-brand-panel">
        <div className="login-pattern" aria-hidden="true" />
        <div className="login-brand-content">
          <span className="login-logo">
            <CounterIcon name="mic" />
          </span>
          <h1>
            <span>KARAOKE</span> NAM PHONG
          </h1>
          <p>Hệ thống quản lý vận hành chuyên nghiệp</p>
          <div className="login-benefits">
            <span>
              <CounterIcon name="rooms" /> Theo dõi phòng và gọi món theo thời gian thực
            </span>
            <span>
              <CounterIcon name="lock" /> Thanh toán từ số liệu máy chủ
            </span>
            <span>
              <CounterIcon name="chart" /> Báo cáo ca và tồn kho minh bạch
            </span>
          </div>
        </div>
      </section>
      <section className="login-form-panel">
        <form className="login-card" onSubmit={submit}>
          <h2>Đăng nhập</h2>
          <p>Nhập thông tin tài khoản để tiếp tục.</p>
          {sessionNotice ? (
            <div className="form-alert" role="status">
              {sessionNotice}
            </div>
          ) : null}
          <Field label="Tên đăng nhập" error={form.formState.errors.username?.message}>
            <span className="login-input">
              <CounterIcon name="user" />
              <input
                className="input"
                autoComplete="username"
                placeholder="Nhập tên đăng nhập"
                autoFocus
                {...form.register('username')}
              />
            </span>
          </Field>
          <div className="login-password">
            <label className="field" htmlFor="login-password">
              <span className="field-label">Mật khẩu</span>
            </label>
            <div className="login-input">
              <CounterIcon name="lock" />
              <input
                id="login-password"
                className="input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Nhập mật khẩu"
                aria-invalid={Boolean(form.formState.errors.password)}
                aria-describedby={
                  form.formState.errors.password ? 'login-password-error' : undefined
                }
                {...form.register('password')}
              />
              <button
                type="button"
                className="login-password-toggle"
                aria-controls="login-password"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setShowPassword(!showPassword)}
              >
                <CounterIcon name={showPassword ? 'eyeOff' : 'eye'} />
              </button>
            </div>
            {form.formState.errors.password ? (
              <span className="field-error" id="login-password-error">
                {form.formState.errors.password.message}
              </span>
            ) : null}
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={rememberUsername}
              onChange={(event) => setRememberUsername(event.target.checked)}
            />
            <span>Nhớ tên đăng nhập trên thiết bị này</span>
          </label>
          {form.formState.errors.root ? (
            <div className="form-alert" role="alert">
              {form.formState.errors.root.message}
            </div>
          ) : null}
          <Button
            className="button-primary button-wide login-submit"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            {!form.formState.isSubmitting ? <CounterIcon name="arrow" /> : null}
          </Button>
          <small>
            <CounterIcon name="lock" /> Quên mật khẩu? Liên hệ Chủ quán để được hỗ trợ.
          </small>
        </form>
      </section>
    </main>
  );
}
