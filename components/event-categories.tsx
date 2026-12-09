import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import Image from 'next/image';

const categories = [
  {
    title: 'Sports & Marathons',
    description: 'Marathons, running events, tournaments and sporting competitions.',
    image: '/categories/sports-marathons.jpg',
  },
  {
    title: 'Fitness & Gym Events',
    description: 'Fitness challenges, bodybuilding, strength competitions and wellness events.',
    image: '/categories/fitness-gym.jpg',
  },
  {
    title: 'Corporate Events',
    description: 'Team-building activities, corporate celebrations and employee engagement.',
    image: '/categories/corporate.jpg',
  },
  {
    title: 'Lifestyle & Entertainment',
    description: 'Festivals, community gatherings, cultural celebrations and social events.',
    image: '/categories/lifestyle-entertainment.jpg',
  },
];

export default async function EventCategories() {
  const imageAvailability = await Promise.all(categories.map(({ image }) =>
    stat(join(process.cwd(), 'public', image)).then((file) => file.isFile(), () => false),
  ));

  return (
    <section aria-labelledby="event-categories" className="w-full px-4 py-8 sm:px-6 lg:px-10">
      <h2 id="event-categories" className="text-3xl">Events Mark &amp; Cruze can showcase</h2>
      <ul className="mt-5 grid max-w-[76rem] gap-4 sm:grid-cols-2 md:grid-cols-4">
        {categories.map(({ title, description, image }, index) => (
          <li key={title} className="group min-w-0">
            <div className={`relative aspect-video overflow-hidden rounded-2xl ${imageAvailability[index] ? 'photo-blend' : 'bg-linear-to-br from-[#30220e] via-[#181208] to-[#0a0a0a]'}`}>
              {imageAvailability[index] && (
                <Image src={image} alt={`${title} event showcase`} fill loading="lazy"
                  sizes="(min-width: 1248px) 292px, (min-width: 768px) calc((100vw - 5rem) / 4), (min-width: 640px) calc((100vw - 3rem) / 2), calc(100vw - 2rem)"
                  className="object-cover motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.03]" />
              )}
            </div>
            <h3 className="mt-3 text-lg font-bold">{title}</h3>
            <p className="mt-1 text-sm text-muted">{description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
