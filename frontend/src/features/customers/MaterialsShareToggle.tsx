import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerRequests } from '../../api/customerRequests.api';
import { Can } from '../../components/Can';
import { apiErrorMessage, toast } from '../../lib/toast';

/** "Müşteri kendi panelinde görsün": yalnız müşteri hesabına bağlı caride çıkar, kapalı gelir. */
export function MaterialsShareToggle({ customerId }: { customerId: string }) {
  return (
    <Can module="customers" level="write">
      <Toggle customerId={customerId} />
    </Can>
  );
}

function Toggle({ customerId }: { customerId: string }) {
  const qc = useQueryClient();
  // Hesap bağlama kapalıysa ya da okunamıyorsa kutu hiç çıkmaz.
  const { data } = useQuery({ queryKey: ['customer-requests', 'links'], queryFn: customerRequests.links, retry: false });
  const link = data?.find((l) => l.status === 'active' && l.customer?.id === customerId);
  const save = useMutation({
    mutationFn: (show: boolean) => customerRequests.showMaterials(link!.id, show),
    onSuccess: (_r, show) => toast.success(show ? 'Müşteri malzemesini panelinde görecek' : 'Müşteri malzemesini artık görmüyor'),
    onError: (e) => toast.error('Kaydedilemedi', apiErrorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: ['customer-requests', 'links'] }),
  });
  if (!link) return null;
  return (
    <label className="flex min-h-[44px] items-center gap-2 text-sm">
      <input type="checkbox" checked={save.isPending ? !!save.variables : link.showMaterials} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} />
      <span>
        Müşteri kendi panelinde malzemesini görsün
        <span className="block text-xs text-slate-500">Tutar ve başka müşterilerin adı görünmez.</span>
      </span>
    </label>
  );
}
