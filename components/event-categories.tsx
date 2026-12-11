import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import Image from 'next/image';
import Link from 'next/link';
import type { Category } from '../lib/event-details';

const categoryItems: Array<{
  key: Category;
  title: string;
  description: string;
  image: string;
}> = [
  {
    key: 'sports-marathons',
    title: 'Sports & Marathons',
    description: 'Marathons, running events, tournaments and sporting competitions.',
    image: '/categories/sports-marathons.jpg',
  },
  {
    key: 'fitness-gym',
    title: 'Fitness & Gym Events',
    description: 'Fitness challenges, bodybuilding, strength competitions and wellness events.',
    image: '/categories/fitness-gym.jpg',
  },
  {
    key: 'corporate',
    title: 'Corporate Events',
    description: 'Team-building activities, corporate celebrations and employee engagement.',
    image: '/categories/corporate.jpg',
  },
  {
    key: 'lifestyle-entertainment',
    title: 'Lifestyle & Entertainment',
    description: 'Festivals, community gatherings, cultural celebrations and social events.',
    image: '/categories/lifestyle-entertainment.jpg',
  },
];

export default async function EventCategories() {
  const imageAvailability = await Promise.all(categoryItems.map(({ image }) =>
    stat(join(process.cwd(), 'public', image)).then((file) => file.isFile(), () => false),
  ));

  return (
    <section aria-labelledby="event-categories" className="w-full px-4 py-8 sm:px-6 sm:py-10 lg:px-10">
      <h2 id="event-categories" className="text-3xl">Events Mark &amp; Cruze can showcase</h2>
      <ul className="mt-5 grid max-w-[76rem] gap-5 sm:grid-cols-2 md:grid-cols-4">
        {categoryItems.map(({ key, title, description, image }, index) => (
          <li key={key} className="group min-w-0">
            <Link href={`/?category=${key}#events`}
              className="flex h-full flex-col rounded-2xl border border-white/10 bg-[#141414] p-3 transition-colors hover:border-gold/50 focus-visible:outline-2">
              <div className={`relative aspect-video overflow-hidden rounded-xl ${imageAvailability[index] ? 'photo-blend' : 'bg-linear-to-br from-[#30220e] via-[#181208] to-[#0a0a0a]'}`}>
                {imageAvailability[index] && (
                  <Image src={image} alt={`${title} event showcase`} fill loading="lazy"
                    sizes="(min-width: 1248px) 292px, (min-width: 768px) calc((100vw - 5rem) / 4), (min-width: 640px) calc((100vw - 3rem) / 2), calc(100vw - 2rem)"
                    className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]" />
                )}
              </div>
              <h3 className="mt-3 text-lg font-bold text-white">{title}</h3>
              <p className="mt-1 text-sm text-muted">{description}</p>
              <span className="mt-auto pt-3 text-xs font-semibold text-gold transition-transform group-hover:translate-x-0.5">
                Explore events →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
