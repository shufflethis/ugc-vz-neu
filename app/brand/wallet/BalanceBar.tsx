import { sumSpentCents, type WalletResponse } from './useBrandWallet';

/** Ein Balken fuer das ganze Guthaben: verfuegbar, reserviert, verbraucht. */
export default function BalanceBar({ data, className = '' }: { data: WalletResponse; className?: string }) {
  const parts = [
    { cents: data.wallet.availableCents, tone: 'bg-white' },
    { cents: data.wallet.reservedCents, tone: 'bg-[#0A5BB8]' },
    { cents: sumSpentCents(data), tone: 'bg-white/40' },
  ];
  const total = parts.reduce((sum, p) => sum + Math.max(0, p.cents), 0);
  return (
    <div aria-hidden="true" className={`flex h-3 w-full gap-0.5 overflow-hidden rounded-full ${total > 0 ? '' : 'bg-white/20'} ${className}`}>
      {total > 0 &&
        parts.map((p, i) => (
          <span
            key={i}
            className={`h-full transition-[flex-grow] duration-500 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${p.tone}`}
            style={{ flexGrow: Math.max(0, p.cents), flexBasis: 0 }}
          />
        ))}
    </div>
  );
}
