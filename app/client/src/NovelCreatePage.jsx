// NovelCreatePage — route /novels/new (design §3.1).
import NovelForm from "./NovelForm.jsx";

export default function NovelCreatePage() {
  return (
    <section>
      <h1>Add a novel</h1>
      <NovelForm />
    </section>
  );
}
