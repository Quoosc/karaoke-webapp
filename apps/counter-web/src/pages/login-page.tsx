import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';

import { useAuth } from '../auth/use-auth';
import { landingPath } from '../auth/route-policy';
import { problemMessage } from '../lib/api';
import { Button, Field } from '../components/ui';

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
        <div className="login-pattern" />
        <div className="login-brand-content">
          <span className="login-logo">♪ KARAOKE NAM PHONG</span>
          <h1>Quản lý karaoke minh bạch và liền mạch.</h1>
          <p>Một không gian vận hành tập trung cho quầy thu ngân và khu vực quản trị nội bộ.</p>
          <div className="login-benefits">
            <span>
              <b>01</b> Trạng thái phòng cập nhật trực tiếp
            </span>
            <span>
              <b>02</b> Thanh toán từ số liệu máy chủ
            </span>
            <span>
              <b>03</b> Quyền truy cập theo tài khoản
            </span>
          </div>
        </div>
      </section>
      <section className="login-form-panel">
        <form className="login-card" onSubmit={submit}>
          <span className="eyebrow">Hệ thống nội bộ</span>
          <h2>Chào mừng trở lại</h2>
          <p>Vai trò được xác định từ tài khoản sau khi đăng nhập.</p>
          {sessionNotice ? <div className="form-alert">{sessionNotice}</div> : null}
          <Field label="Tên đăng nhập" error={form.formState.errors.username?.message}>
            <input
              className="input"
              autoComplete="username"
              autoFocus
              {...form.register('username')}
            />
          </Field>
          <Field label="Mật khẩu" error={form.formState.errors.password?.message}>
            <input
              className="input"
              type="password"
              autoComplete="current-password"
              {...form.register('password')}
            />
          </Field>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={rememberUsername}
              onChange={(event) => setRememberUsername(event.target.checked)}
            />
            <span>Nhớ tên đăng nhập trên thiết bị này</span>
          </label>
          {form.formState.errors.root ? (
            <div className="form-alert">{form.formState.errors.root.message}</div>
          ) : null}
          <Button
            className="button-primary button-wide"
            type="submit"
            disabled={form.formState.isSubmitting}
          >
            {form.formState.isSubmitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
          </Button>
          <small>Quên mật khẩu? Liên hệ Owner để được hỗ trợ.</small>
        </form>
      </section>
    </main>
  );
}
