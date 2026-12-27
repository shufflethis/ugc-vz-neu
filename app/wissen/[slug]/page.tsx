import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import ContactButton from '../../components/ContactButton';
import ArticleAction from '../../components/ArticleAction';
import { getArticleQuickStart } from '../../lib/article-quick-start';
import { getArticleAudience, getAudienceCta } from '../../lib/article-audience';
import { injectTieredInternalLinks } from '../../lib/internal-link-pyramid';
import JsonLdScript from './JsonLdScript';
import BreadcrumbSchema from '../../components/BreadcrumbSchema';
import {
  absoluteContentUrl,
  getAuthor,
  getContentPost,
  getPublishedPosts,
  getRelatedPosts,
} from '../../lib/content-repository';

export const dynamicParams = false;

export function generateStaticParams() {
  return getPublishedPosts().map((post) => ({ slug: post.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }): Metadata {
  const post = getContentPost(params.slug);
  if (!post) return { title: 'Artikel nicht gefunden', robots: { index: false, follow: false } };
  const author = getAuthor(post.authorId);
  const postUrl = `https://ugc-vz.de/wissen/${post.slug}`;
  const image = absoluteContentUrl(post.featuredImage);
  return {
    title: post.title,
    description: post.excerpt,
    keywords: post.categories,
    authors: [{ name: author.name, url: author.url }],
    alternates: { canonical: postUrl },
    openGraph: {
      title: post.title,
      description: post.excerpt,
      type: 'article',
      publishedTime: post.publishedAt,
      modifiedTime: post.modifiedAt,
      authors: [author.name],
      url: postUrl,
      siteName: 'UGC VZ',
      locale: 'de_DE',
      images: [{ url: image, width: 1024, height: 576, alt: post.featuredImageAlt }],
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.excerpt,
      images: [image],
    },
  };
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('de-DE', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Europe/Berlin',
  }).format(new Date(value));
}

export default function BlogPostPage({ params }: { params: { slug: string } }) {
  const post = getContentPost(params.slug);
  if (!post) notFound();
  const author = getAuthor(post.authorId);
  const postUrl = `https://ugc-vz.de/wissen/${post.slug}`;
  // Ein Artikel ueber Creator-Honorare braucht einen anderen Abschluss als einer
  // ueber Kampagnen-Briefings. Bis hierher bekamen beide denselben.
  const cta = getAudienceCta(getArticleAudience(post.slug));
  const quickStart = getArticleQuickStart(post.slug);
  const image = absoluteContentUrl(post.featuredImage);
  const readingTime = Math.max(1, Math.ceil(post.wordCount / 220));
  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    '@id': `${postUrl}#article`,
    mainEntityOfPage: { '@type': 'WebPage', '@id': postUrl },
    headline: post.title,
    description: post.excerpt,
    image: [image],
    datePublished: post.publishedAt,
    dateModified: post.modifiedAt,
    inLanguage: 'de-DE',
    wordCount: post.wordCount,
    author: {
      '@type': 'Person',
      name: author.name,
      url: absoluteContentUrl(author.url),
      sameAs: author.sameAs,
    },
    publisher: {
      '@type': 'Organization',
      '@id': 'https://ugc-vz.de/#organization',
      name: 'UGC VZ',
      url: 'https://ugc-vz.de',
      logo: { '@type': 'ImageObject', url: 'https://ugc-vz.de/ugc-vz-logo.webp' },
    },
  };
  const faqSchema = post.faqs.length ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    '@id': `${postUrl}#faq`,
    mainEntity: post.faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: { '@type': 'Answer', text: faq.answer },
    })),
  } : null;
  const relatedPosts = getRelatedPosts(post.slug);
  const { plan: linkPlan, result: enrichedContent } = injectTieredInternalLinks({
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    contentHtml: post.contentHtml,
    relatedPosts,
  });
  const upwardHubs = [linkPlan.primaryTier1, ...linkPlan.tier2Hubs];

  return (
    <div className="min-h-screen text-ink">
      <JsonLdScript data={articleSchema} />
      {faqSchema && <JsonLdScript data={faqSchema} />}
      <BreadcrumbSchema items={[
        { name: 'Home', url: 'https://ugc-vz.de' },
        { name: 'Wissen', url: 'https://ugc-vz.de/wissen' },
        { name: post.title, url: postUrl },
      ]} />


      <nav className="px-4 sm:px-8 md:px-16 lg:px-24 pt-8 mb-6" aria-label="Breadcrumb">
        <div className="max-w-4xl mx-auto flex items-center gap-2 text-sm text-ink-soft">
          <Link href="/" className="hover:text-geo-violet">Home</Link><span>/</span>
          <Link href="/wissen" className="hover:text-geo-violet">Wissen</Link><span>/</span>
          <span aria-current="page" className="truncate">{post.title}</span>
        </div>
      </nav>

      <div className="px-4 sm:px-8 md:px-16 lg:px-24 pb-24">
        <article className="max-w-4xl mx-auto">
          <header className="mb-12">
            <div className="flex flex-wrap gap-2 mb-6">
              {(post.categories.length ? post.categories : ['UGC']).map((category) => (
                <span key={category} className="px-4 py-2 bg-geo-green/10 text-geo-violet text-sm rounded-full border border-hairline">{category}</span>
              ))}
            </div>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold mb-6 leading-tight">{post.title}</h1>
            <div className="flex flex-wrap items-center gap-4 text-ink-soft mb-8 text-sm">
              <Link href={author.url} className="font-semibold text-[#202124] underline decoration-[#DCE2EA] underline-offset-4 hover:text-[#06458F]">
                Autor: {author.name}
              </Link>
              <span>·</span>
              <span>Veröffentlicht: <time dateTime={post.publishedAt}>{formatDate(post.publishedAt)}</time></span>
              <span>·</span>
              <span>Geprüft: <time dateTime={post.modifiedAt || post.publishedAt}>{formatDate(post.modifiedAt || post.publishedAt)}</time></span>
              <span>·</span>
              <span>{readingTime} Min. Lesezeit</span>
            </div>
            {quickStart && <section className="mb-8 rounded-2xl border border-hairline bg-surface p-5 sm:p-7" aria-labelledby="article-quick-start">
              <h2 id="article-quick-start" className="text-xl font-bold text-ink">Das Wichtigste für deinen nächsten Schritt</h2>
              <p className="mt-3 leading-7 text-ink-soft">{quickStart.answer}</p>
              <ul className="my-5 list-disc space-y-2 pl-5 text-ink-soft">{quickStart.checklist.map((item) => <li key={item}>{item}</li>)}</ul>
              <ArticleAction slug={post.slug} target={quickStart.target} placement="quick_start" href={quickStart.href}>{quickStart.label}</ArticleAction>
              {quickStart.target === 'brand' && <p className="mt-3 text-sm text-ink-soft">Kostenloses Marken-Konto, kein Abo, feste Budget-Obergrenze in jeder View-Kampagne.</p>}
            </section>}
            {post.featuredImage !== '/placeholder-blog.svg' && (
              <div className="relative aspect-video w-full rounded-xl overflow-hidden mb-12">
                <Image src={post.featuredImage} alt={post.featuredImageAlt} fill className="object-cover" priority sizes="(max-width: 896px) 100vw, 896px" />
              </div>
            )}
          </header>
          <div className="prose prose-lg max-w-none" dangerouslySetInnerHTML={{ __html: enrichedContent.html }} />
        </article>
      </div>

      {/* Tier 3 -> Tier 2 & Tier 1 Cluster-Hubs */}
      <section className="px-4 sm:px-8 md:px-16 lg:px-24 pb-16 bg-white" aria-labelledby="article-upward-hubs">
        <div className="max-w-4xl mx-auto">
          <h2 id="article-upward-hubs" className="text-2xl font-bold mb-6 text-[#202124]">
            Passende Bereiche &amp; Tools auf UGC VZ
          </h2>
          <div className="grid md:grid-cols-3 gap-5">
            {upwardHubs.map((hub) => (
              <Link
                key={hub.href}
                href={hub.href}
                data-link-tier={hub.tier}
                className={`surface-card rounded-xl p-5 flex flex-col justify-between transition-colors ${
                  hub.tier === 1
                    ? 'border-[#06458F]/35 bg-[#F5F8FC] hover:border-[#06458F]'
                    : 'hover:border-[#06458F]'
                }`}
              >
                <div>
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                      hub.tier === 1
                        ? 'bg-[#06458F] text-white'
                        : 'bg-[#EBF2FA] text-[#06458F]'
                    }`}
                  >
                    {hub.label}
                  </span>
                  <h3 className="mt-3 text-base font-bold text-[#202124] leading-snug">{hub.title}</h3>
                  <p className="mt-2 text-xs leading-5 text-ink-soft">{hub.description}</p>
                </div>
                <span className="mt-4 text-xs font-bold text-[#06458F]">Jetzt ansehen →</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {relatedPosts.length > 0 && (
        <section className="px-4 sm:px-8 md:px-16 lg:px-24 pb-16 bg-white">
          <div className="max-w-4xl mx-auto">
            <h2 className="text-2xl font-bold mb-6">Weiterführende Artikel</h2>
            <div className="grid md:grid-cols-3 gap-6">
              {relatedPosts.map((related) => (
                <Link
                  key={related.slug}
                  href={`/wissen/${related.slug}`}
                  data-link-tier={3}
                  className="surface-card rounded-lg p-6 hover:border-geo-violet transition-colors"
                >
                  <h3 className="text-lg font-bold text-geo-violet mb-2 leading-snug">{related.title}</h3>
                  <p className="text-ink-soft text-sm leading-relaxed line-clamp-3">{related.excerpt}</p>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="px-4 sm:px-8 md:px-16 lg:px-24 py-16 grad-subtle">
        <div className="max-w-4xl mx-auto text-center">
          <h2 className="text-3xl font-bold mb-6"><span className="gradient-text">{cta.footer.heading}</span></h2>
          <p className="text-xl text-ink-soft mb-8 max-w-2xl mx-auto">{cta.footer.text}</p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center">
            <ArticleAction slug={post.slug} target={cta.footer.primary.href.startsWith('/creator') ? 'creator' : 'brand'} placement="footer" href={cta.footer.primary.href}>
              {cta.footer.primary.label}
            </ArticleAction>
            <ContactButton>Kontakt aufnehmen</ContactButton>
          </div>
          {cta.footer.secondary && (
            <p className="text-sm text-ink-soft/80 mt-6 max-w-2xl mx-auto">{cta.footer.secondary}</p>
          )}
        </div>
      </section>
    </div>
  );
}
