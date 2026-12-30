import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { addBusiness, fetchRegistrationOptions, type AddBusinessInput } from '../../api/registration.api';
import { LoadingBlock, Spinner } from '../../components/ui/Loading';
import { useAuth } from '../../context/AuthContext';
import { apiErrorMessage, toast } from '../../lib/toast';
import { BusinessFields, businessErrors } from './BusinessFields';

const EMPTY: AddBusinessInput = { businessName: '', province: '', district: '', addressLine: '', businessPhone: '', labelIds: [] };

/** Sahibin yeni işletmesi: kendi deposu, müşterileri ve ayarlarıyla boş açılır. */
export function NewBusinessPage() {
  const { refreshMe, setShop } = useAuth();
  const navigate = useNavigate();
  const { data: options, isLoading } = useQuery({ queryKey: ['registration-options'], queryFn: fetchRegistrationOptions, staleTime: 60_000 });
  const [form, setForm] = useState(EMPTY);
  const [tried, setTried] = useState(false);
  const problems = businessErrors(form);
  const mut = useMutation({
    mutationFn: () => addBusiness({ ...form, addressLine: form.addressLine?.trim() || undefined, businessPhone: form.businessPhone?.trim() || undefined }),
    onSuccess: async (res) => {
      await refreshMe();
      if (res.status !== 'active') return;
      toast.success(res.message);
      setShop(res.shop.id);
      navigate('/');
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!Object.keys(problems).length && !mut.isPending) mut.mutate();
  };

  if (mut.data?.status === 'pending') {
    return (
      <div className="card mx-auto max-w-xl space-y-3 text-center">
        <h1 className="text-xl font-bold">{mut.data.shop.name} kaydedildi</h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{mut.data.message}</p>
        <Link to="/" className="btn-primary">
          Çalışmaya devam et
        </Link>
      </div>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-xl space-y-4">
      <div>
        <h1 className="text-xl font-bold">Yeni işletme ekle</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Boş açılır: deposu, müşterileri ve teklifleri diğer işletmelerinizden ayrıdır.</p>
      </div>
      <div className="card space-y-4">
        {isLoading || !options ? <LoadingBlock rows={3} /> : <BusinessFields value={form} onChange={(p) => setForm((f) => ({ ...f, ...p }))} labels={options.labels} errors={tried ? problems : {}} />}
        {mut.isError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {apiErrorMessage(mut.error, 'İşletme açılamadı. Tekrar deneyin.')}
          </p>
        )}
        <button type="submit" className="btn-primary w-full" disabled={mut.isPending || !options}>
          {mut.isPending ? <Spinner /> : 'İşletmeyi ekle'}
        </button>
      </div>
    </form>
  );
}
