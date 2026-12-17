import { VERIFIED_AT_LABEL } from '../lib/competitors';

/**
 * Methodik- und Betroffenheitshinweis. Steht wortgleich auf Hub und Detailseiten,
 * damit die Offenlegung nicht auseinanderläuft.
 */
export default function MethodikNote({ className = '' }: { className?: string }) {
  return (
    <p className={`text-xs text-ink-soft/70 ${className}`}>
      Methodik: Alle Angaben stammen von den öffentlich zugänglichen Websites der Anbieter, zuletzt geprüft am{' '}
      {VERIFIED_AT_LABEL}. Wo ein Anbieter keine Preise veröffentlicht, steht &bdquo;nicht öffentlich&quot; statt einer Schätzung. UGC VZ
      ist unser eigenes Angebot. Die Seite ist also kein neutraler Test, sondern ein Vergleich aus unserer Sicht mit
      belegten Zahlen.
    </p>
  );
}
