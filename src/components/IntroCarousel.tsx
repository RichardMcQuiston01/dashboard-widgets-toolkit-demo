import { useState, type KeyboardEvent, type ReactElement } from 'react';
import type { IntroSection, TabIntro } from '../data/intro';

/** Most slides a carousel shows; sections are grouped to stay within it. */
const MAX_SLIDES = 4;

/** Groups sections into at most MAX_SLIDES slides, keeping their order. */
export function groupSections(
  sections: readonly IntroSection[]
): IntroSection[][] {
  const sectionsPerSlide: number = Math.max(
    1,
    Math.ceil(sections.length / MAX_SLIDES)
  );
  const slides: IntroSection[][] = [];
  for (let start = 0; start < sections.length; start += sectionsPerSlide) {
    slides.push(sections.slice(start, start + sectionsPerSlide));
  }
  return slides;
}

const arrowClass: string =
  'inline-flex size-9 items-center justify-center rounded-full border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800';

export interface IntroCarouselProps {
  readonly intro: TabIntro;
}

/**
 * A tab's introduction: the lead sentence, then its sections a few at a time
 * with previous/next arrows (also the Left and Right keys) and slide dots.
 * Give it a `key` so each tab starts on its first slide.
 */
export function IntroCarousel({ intro }: IntroCarouselProps): ReactElement {
  const slides: IntroSection[][] = groupSections(intro.sections);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const lastIndex: number = slides.length - 1;
  const currentSlide: IntroSection[] = slides[slideIndex] ?? [];

  const goTo = (index: number): void => {
    setSlideIndex(Math.min(Math.max(index, 0), lastIndex));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key === 'ArrowLeft') {
      goTo(slideIndex - 1);
    } else if (event.key === 'ArrowRight') {
      goTo(slideIndex + 1);
    }
  };

  return (
    <div
      className="max-w-3xl space-y-4 text-sm text-slate-700 dark:text-slate-300"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${intro.title} introduction`}
      onKeyDown={onKeyDown}
    >
      <p className="text-base">{intro.lead}</p>
      <div
        className="min-h-56 space-y-4"
        role="group"
        aria-roledescription="slide"
        aria-label={`${slideIndex + 1} of ${slides.length}`}
        aria-live="polite"
      >
        {currentSlide.map((section) => (
          <section key={section.heading}>
            <h3 className="mb-1 text-sm font-semibold text-brand-700 dark:text-brand-200">
              {section.heading}
            </h3>
            <ul className="list-disc space-y-1 pl-5 marker:text-brand-400">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {slides.length > 1 ? (
        <div className="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-700">
          <button
            type="button"
            className={arrowClass}
            aria-label="Previous"
            disabled={slideIndex === 0}
            onClick={() => goTo(slideIndex - 1)}
          >
            <span aria-hidden="true">&larr;</span>
          </button>
          <div className="flex items-center gap-2">
            {slides.map((slide, index) => (
              <button
                key={slide[0]?.heading ?? index}
                type="button"
                aria-label={`Go to slide ${index + 1} of ${slides.length}`}
                aria-current={index === slideIndex ? 'true' : undefined}
                className={`size-2.5 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 ${
                  index === slideIndex
                    ? 'bg-brand-600 dark:bg-brand-300'
                    : 'bg-slate-300 hover:bg-slate-400 dark:bg-slate-600 dark:hover:bg-slate-500'
                }`}
                onClick={() => goTo(index)}
              />
            ))}
          </div>
          <button
            type="button"
            className={arrowClass}
            aria-label="Next"
            disabled={slideIndex === lastIndex}
            onClick={() => goTo(slideIndex + 1)}
          >
            <span aria-hidden="true">&rarr;</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
