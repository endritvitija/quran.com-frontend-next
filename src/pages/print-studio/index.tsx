/* eslint-disable i18next/no-literal-string -- The print editor uses English controls alongside Albanian book content. */
import dynamic from 'next/dynamic';
import Head from 'next/head';

const Studio = dynamic(() => import('@/components/PrintStudio'), { ssr: false });

export default function PrintStudioPage() {
  return (
    <>
      <Head>
        <title>Quran Print Studio</title>
        <meta name="robots" content="noindex" />
      </Head>
      <Studio />
    </>
  );
}
